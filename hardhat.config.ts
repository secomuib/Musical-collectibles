import { HardhatUserConfig } from "hardhat/config";
import "@nomicfoundation/hardhat-toolbox";
import * as dotenv from "dotenv";
dotenv.config();

const config: HardhatUserConfig = {
  solidity: {
    version: "0.8.23",
    settings: {
      // Enable optimizer for smaller/cheaper bytecode
      optimizer: { enabled: true, runs: 200 }
    }
  },
  networks: {
    // Local networks
    hardhat: {},
    localhost: {
      url: "http://127.0.0.1:8545"
    }
    // Sepolia or other networks can be added here
  }
};

export default config;
