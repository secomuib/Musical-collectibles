/// <reference types="vite/client" />
// Typed env variables used by the app

interface ImportMetaEnv {
  VITE_RPC_URL: string;
  readonly VITE_NFT_ADDRESS: string;
  readonly VITE_TOKEN_ADDRESS: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
