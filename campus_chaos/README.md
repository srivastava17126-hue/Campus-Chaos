# CAMPUS CHAOS — online multiplayer prototype

This is a Node.js + Socket.IO game server with a browser-based 3D arena and phone controller.

## Online deployment
The project is configured for Railway (Dockerfile + railway.json) and Render (render.yaml). A public HTTPS deployment is required for players on separate internet connections.

### Railway
1. Connect the Railway app in ChatGPT / sign in to Railway when prompted.
2. Create a new project from this source folder or its GitHub repository.
3. Deploy using the included Dockerfile. Railway assigns a public domain.
4. Open the public HTTPS domain on the host laptop. The QR code will automatically encode that domain and room code.
5. Players scan the QR using any internet connection.

### Local test (fallback)
Requires Node.js 18+. Run `npm install` then `npm start`, and open `http://localhost:3000`. For phones on the same Wi-Fi, open the host page using the laptop's LAN IP.

## Game controls
- Phone joystick: move
- Jump: jump input (prototype implementation)
- Dash: short speed burst

## Included
- Host-created four-digit rooms
- Up to four player connections
- QR-based join URL
- Socket.IO shared room state
- 3D browser arena and animated obstacles
- 120-second timer, scores, standings, results screen
- `/healthz` endpoint for deployment health checks

## Prototype caveat
This is a multiplayer proof-of-concept, not a production-ready commercial game. Obstacle collision and character physics are still simplified and need further gameplay testing. The frontend uses Three.js and QRCode.js from public CDNs, so internet access is needed.
