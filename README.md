# musicnfts

Proyecto inicial para **ver NFTs** en un frontend React (TS) conectado a un contrato ERC721 sencillo.
Incluye:
- Hardhat + contratos: `EpisodeCoin` (ERC20), `MusicNFTs` (ERC721 Enumerable), `NFTSwap` y `EPISRewards`.
- Script de despliegue con contratos listos para usar en local y recompensas iniciales.
- Frontend Vite + React + TS usando `ethers` v6.

## Requisitos
- Node.js 18+
- npm (o pnpm/yarn si prefieres)

## 1) Instalar dependencias de contratos
```bash
cd musicnfts
npm install
```

## 2) Levantar nodo local y desplegar
En una terminal:
```bash
npx hardhat compile
```
```bash
npx hardhat node
```
Esto mostrará 20 cuentas con sus claves privada.

En otra terminal (misma carpeta `musicnfts`):
```bash
npm run deploy:local
```
Al final verás las **direcciones** de `EpisodeCoin`, `MusicNFTs`, `NFTSwap`, `EPISRewards` y `UserRegistry`.
Guarda todas para la configuración del frontend.

## 3) Configurar frontend
```bash
cd frontend
# Copia frontend/.env.local.example a frontend/.env.local y rellena:
#   VITE_NFT_ADDRESS=<dirección MusicNFTs>
#   VITE_TOKEN_ADDRESS=<dirección EpisodeCoin>
#   VITE_SWAP_ADDRESS=<dirección SwapNFT>
#   VITE_REWARDS_ADDRESS=<dirección EPISRewards>
#   VITE_USER_REGISTRY_ADDRESS=<dirección UserRegistry>
npm install
npm run dev
```
Abre `http://localhost:5173` en tu navegador.

## 4) Conectar wallet y ver NFTs
- En MetaMask, añade la red **Localhost 8545** (`RPC URL = http://127.0.0.1:8545` y `Chain ID = 31337`).
- Importa una de las cuentas que salen en `npx hardhat node` (usa la clave privada).
- En la app pulsa **Conectar wallet** y luego **Cargar NFTs**.

¡Listo!
