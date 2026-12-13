# AI Mega Movie Studio — पूरा प्रोजेक्ट गाइड (हिंदी)

## परिचय
यह **AI Mega Movie Studio** का पूरा वास्तविक प्रोजेक्ट पैकेज है, जिसमें सभी **18 Sections**, **17 Emotions**, **Story-to-Movie स्वचालित Workflow**, **Characters**, **Locations**, **Environments**, **Emotions Engine**, **Scene Director (Dialogue, Camera Angle, Action, Background, Voice)**, **Timeline Editor**, **FFmpeg MP4 Export**, **Auto-Save / Resume / Failed Scene Retry**, और **Android Termux** सपोर्ट शामिल हैं। बाहरी AI मॉडल अनुपलब्ध होने पर संबंधित मॉड्यूल (`video_generation`, `image_to_video`, `image_generation`, `hindi_tts`) `NOT CONFIGURED` रहते हैं और कोई नकली AI जनरेशन नहीं होती।

---

## Android Termux में इंस्टॉलेशन गाइड

### चरण 1: Termux और आवश्यक पैकेज अपडेट करें
Termux खोलें और नीचे दी गई कमांड चलाएँ:
```bash
pkg update -y && pkg install -y nodejs ffmpeg unzip
```

### चरण 2: ZIP फ़ाइल निकालें और प्रोजेक्ट फ़ोल्डर में जाएं
```bash
unzip ai-mega-movie-studio.zip
cd ai_mega_movie_studio
```

### चरण 3: `INSTALL.sh` चलाकर स्वचालित सेटअप करें
```bash
chmod +x INSTALL.sh
./INSTALL.sh
```
यह स्क्रिप्ट:
- आवश्यक Termux पैकेज (`nodejs`, `ffmpeg`, `unzip`) जाँचती/इंस्टॉल करती है।
- यदि `.env` मौजूद नहीं है तो `.env.example` से `.env` बनाती है।
- `data/` और `exports/` डायरेक्टरी तैयार करती है।
- `npm install` चलाकर Node.js dependencies इंस्टॉल करती है।

### चरण 4: एप्लिकेशन शुरू करें
```bash
npm run termux:start
```
या सामान्य स्टार्ट के लिए:
```bash
npm start
```
सर्वर चलने के बाद ब्राउज़र में `http://localhost:3000` खोलें।

---

## मुख्य शामिल फीचर्स
- **सभी 18 Sections व 17 Emotions:** `modules.config.json` और `services/projectStore.js` में सभी 18 सेक्शन और 17 भावनाएँ (`neutral`, `joy`, `sadness`, `anger`, `fear`, `surprise`, `disgust`, `anticipation`, `trust`, `determination`, `hope`, `nostalgia`, `anxiety`, `awe`, `compassion`, `sarcasm`, `triumph`) उपलब्ध हैं।
- **Story-to-Movie स्वचालित Workflow:** कहानी के आधार पर पात्र, स्थान, वातावरण, भावनाएँ, सीन, स्टोरीबोर्ड और टाइमलाइन सीक्वेंस तैयार करता है।
- **Characters, Locations, Environments व Emotions Engine:** पात्रों की निरंतरता, स्थान विवरण, समय/मौसम/प्रकाश वातावरण और भाव विश्लेषण शामिल हैं।
- **Backend व Frontend:** `server.js`, `routes/studioRoutes.js`, `services/projectStore.js`, `services/ffmpegExporter.js`, `services/strictModuleGuard.js`, और `public/index.html`।
- **FFmpeg Export:** `services/ffmpegExporter.js` के माध्यम से वास्तविक MP4 एक्सपोर्ट (`exports/`) उपलब्ध है।
