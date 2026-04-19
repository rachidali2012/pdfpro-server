const express = require('express');
const cors = require('cors');
const axios = require('axios');
const FormData = require('form-data');

const app = express();
const PORT = process.env.PORT || 3000;
const API_KEY = process.env.ILOVEPDF_KEY;

app.use(cors());
app.use(express.json({ limit: '30mb' }));

app.get('/', (req, res) => {
  res.json({ status: 'PDFPro server running' });
});

app.post('/convert', async (req, res) => {
  try {
    if (!API_KEY) throw new Error('ILOVEPDF_KEY non définie');

    const { fileBase64, filename, tool } = req.body;
    if (!fileBase64 || !filename || !tool) {
      return res.status(400).json({ error: 'Paramètres manquants' });
    }

    // 1. Authentification
    const authRes = await axios.post('https://api.ilovepdf.com/v1/auth', {
      public_key: API_KEY,
    });
    const token = authRes.data.token;
    if (!token) throw new Error('Auth échouée');

    // 2. Démarrer la tâche
    const startRes = await axios.get(
      `https://api.ilovepdf.com/v1/start/${tool}`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    const { server, task } = startRes.data;

    // 3. Upload du fichier
    const fileBytes = Buffer.from(fileBase64, 'base64');
    const fd = new FormData();
    fd.append('task', task);
    fd.append('file', fileBytes, {
      filename,
      contentType: 'application/octet-stream',
    });

    const uploadRes = await axios.post(`https://${server}/v1/upload`, fd, {
      headers: { Authorization: `Bearer ${token}`, ...fd.getHeaders() },
      maxBodyLength: Infinity,
      maxContentLength: Infinity,
    });
    const serverFilename = uploadRes.data.server_filename;
    if (!serverFilename) throw new Error('Upload échoué');

    // 4. Lancer la conversion
    await axios.post(
      `https://${server}/v1/process`,
      { task, tool, files: [{ server_filename: serverFilename, filename }] },
      { headers: { Authorization: `Bearer ${token}` } }
    );

    // 5. Télécharger le résultat
    const downloadRes = await axios.get(
      `https://${server}/v1/download/${task}`,
      {
        headers: { Authorization: `Bearer ${token}` },
        responseType: 'arraybuffer',
        maxContentLength: Infinity,
      }
    );

    const resultBase64 = Buffer.from(downloadRes.data).toString('base64');
    res.json({ convertedBase64: resultBase64 });
  } catch (e) {
    console.error('Erreur:', e.message, e.response?.data);
    res.status(500).json({ error: e.message });
  }
});

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
