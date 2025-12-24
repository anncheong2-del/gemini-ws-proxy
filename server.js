const express = require('express');
const WebSocket = require('ws');
const http = require('http');

const app = express();
const server = http.createServer(app);

// ✅ 正確：從環境變量讀取 API Key
// 在Render設置環境變量 MY_API_KEY
const MY_API_KEY = process.env.MY_API_KEY;

if (!MY_API_KEY) {
  console.error('❌ 錯誤：請設置環境變量 MY_API_KEY');
  console.error('   在Render Dashboard → Environment Variables 中設置');
  process.exit(1);
}

console.log(`✅ 已加載 API Key: ${MY_API_KEY.substring(0, 15)}...`);

// 🏥 健康檢查端點
app.get('/health', (req, res) => {
  res.json({ 
    status: 'ok',
    service: 'Gemini WebSocket Proxy',
    timestamp: new Date().toISOString(),
    note: '此服務供 ais2api 用作 WebSocket 出口代理'
  });
});

// 🔌 WebSocket 代理主邏輯
const wss = new WebSocket.Server({ server });

wss.on('connection', (clientWs, request) => {
  console.log(`🔌 新 WebSocket 連接: ${request.url}`);
  
  // 解析客戶端請求的URL
  const clientUrl = request.url;  // 例如: /v1beta/models/gemini-3-pro-preview:streamGenerateContent
  
  // 🔥 關鍵：構建到 Google 的 WebSocket URL
  // 注意：直接使用客戶端請求的完整路徑
  const googleWsUrl = `wss://generativelanguage.googleapis.com${clientUrl}?key=${MY_API_KEY}`;
  
  console.log(`🔄 轉發到 Google: ${googleWsUrl.replace(MY_API_KEY, '***')}`);
  
  // 創建到 Google 的連接
  const googleWs = new WebSocket(googleWsUrl, {
    headers: {
      'User-Agent': 'Google-Cloud-Render-Client/1.0',
      'Origin': 'https://generativelanguage.googleapis.com'
    }
  });
  
  // 消息轉發：客戶端 → Google
  clientWs.on('message', (data) => {
    if (googleWs.readyState === WebSocket.OPEN) {
      googleWs.send(data);
    }
  });
  
  // 消息轉發：Google → 客戶端
  googleWs.on('message', (data) => {
    if (clientWs.readyState === WebSocket.OPEN) {
      clientWs.send(data);
    }
  });
  
  // 錯誤處理
  googleWs.on('error', (error) => {
    console.error('❌ Google 連接錯誤:', error.message);
    clientWs.close(1011, 'Google connection failed');
  });
  
  googleWs.on('open', () => {
    console.log('✅ 成功連接到 Google WebSocket');
  });
  
  // 連接關閉處理
  googleWs.on('close', () => {
    clientWs.close();
  });
  
  clientWs.on('close', () => {
    googleWs.close();
  });
});

// 🚀 啟動服務
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`
✨✨✨ Gemini WebSocket 出口代理 ✨✨✨

🌐 服務運行在端口: ${PORT}
🔌 WebSocket端點: wss://localhost:${PORT}
🏥 健康檢查: http://localhost:${PORT}/health

🎯 此服務供 ais2api 使用
   在 ais2api 配置中設置:
   websocket_url: "wss://你的-render-url.onrender.com"

🔧 注意事項:
   - 此代理使用 Render 的 IP 連接 Google
   - 強制使用環境變量中的 API Key
   - 支持所有 Google AI Studio WebSocket 端點

🚀 準備接收來自 ais2api 的 WebSocket 連接...
  `);
});