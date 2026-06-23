require('dotenv').config();
const express = require('express');
const path = require('path');
const multer = require('multer');
const { S3Client, PutObjectCommand } = require('@aws-sdk/client-s3');

const app = express();
const PORT = process.env.PORT || 3000;

// ===== CLOUDFLARE R2 ТОХИРГОО =====
// R2 нь S3-compatible API ашигладаг тул AWS SDK-р шууд холбогддог.
// Эдгээр утгуудыг .env файлд тохируулна уу (Cloudflare dashboard → R2 → Manage R2 API Tokens):
//   R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME, R2_PUBLIC_URL
const r2Client = new S3Client({
    region: 'auto',
    endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    credentials: {
        accessKeyId: process.env.R2_ACCESS_KEY_ID,
        secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
    },
});

const R2_BUCKET_NAME = process.env.R2_BUCKET_NAME;
const R2_PUBLIC_URL = process.env.R2_PUBLIC_URL; // жишээ: https://pub-xxxx.r2.dev

// ===== MULTER: ВИДЕО ФАЙЛЫГ RAM ДЭЭР ХҮЛЭЭН АВНА (ДИСК РУУ БИЧИХГҮЙ) =====
const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 2 * 1024 * 1024 * 1024 }, // 2GB хязгаар — шаардлагаараа тохируул
    fileFilter: (req, file, cb) => {
        if (!file.mimetype.startsWith('video/')) {
            return cb(new Error('Зөвхөн видео файл оруулна уу!'));
        }
        cb(null, true);
    },
});

app.use(express.static(__dirname));

// ===== ВИДЕО UPLOAD ENDPOINT (ЗӨВХӖН ВИДЕО Л R2-Д ХАДГАЛАГДАНА) =====
// Админ панелаас видео файл сонгоход энэ endpoint руу шууд upload хийгдэж,
// буцаж ирсэн public URL-г episode-ийн "file" талбарт хадгална.
app.post('/api/upload-video', upload.single('video'), async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ error: 'Видео файл олдсонгүй.' });
        }
        if (!process.env.R2_ACCOUNT_ID || !R2_BUCKET_NAME || !R2_PUBLIC_URL) {
            return res.status(500).json({ error: 'Серверийн R2 тохиргоо дутуу байна (.env шалгана уу).' });
        }

        const ext = path.extname(req.file.originalname) || '.mp4';
        const safeBase = path.basename(req.file.originalname, ext).replace(/[^a-zA-Z0-9_-]/g, '_');
        const key = `videos/${Date.now()}-${safeBase}${ext}`;

        await r2Client.send(new PutObjectCommand({
            Bucket: R2_BUCKET_NAME,
            Key: key,
            Body: req.file.buffer,
            ContentType: req.file.mimetype,
        }));

        const publicUrl = `${R2_PUBLIC_URL.replace(/\/$/, '')}/${key}`;
        res.json({ url: publicUrl, key });
    } catch (err) {
        console.error('R2 upload алдаа:', err);
        res.status(500).json({ error: 'Видео R2 руу хадгалахад алдаа гарлаа.' });
    }
});

app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'index.html'));
});

app.listen(PORT, () => {
    console.log(`🚀 Сервер амжилттай аслаа: http://localhost:${PORT}`);
});