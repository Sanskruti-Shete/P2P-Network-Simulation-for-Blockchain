// main.ts - Complete blockchain with smart contracts, NFTs, and DApp support
import crypto from "crypto";
import elliptic from "elliptic";
import { Server } from "ws";
import express from "express";
import { Command } from "commander";
import readline from "readline";

// ==================== TYPES AND INTERFACES ====================
interface NFT {
  id: string;
  owner: string;
  metadata: any;
  contractAddress: string;
}

interface SmartContract {
  address: string;
  code: string;
  storage: Map<string, any>;
  owner: string;
}

interface DApp {
  id: string;
  name: string;
  description: string;
  contractAddresses: string[];
  frontendUrl?: string;
}

// ==================== TRANSACTION CLASS ====================
class Transaction {
  constructor(
    public fromAddress: string | null,
    public toAddress: string,
    public amount: number,
    public signature?: string,
    public data?: any, // For smart contract calls, NFT transfers, etc.
    public type: string = "transfer" // transfer, contract_deploy, contract_call, nft_mint, nft_transfer
  ) {}

  calculateHash(): string {
    return crypto
      .createHash("sha256")
      .update(
        this.fromAddress +
          this.toAddress +
          this.amount +
          JSON.stringify(this.data) +
          this.type
      )
      .digest("hex");
  }

  signTransaction(signingKey: elliptic.ec.KeyPair): void {
    if (this.fromAddress && signingKey.getPublic("hex") !== this.fromAddress) {
      throw new Error("You cannot sign transactions for other wallets!");
    }

    const hashTx = this.calculateHash();
    const sig = signingKey.sign(hashTx, "base64");
    this.signature = sig.toDER("hex");
  }

  isValid(): boolean {
    if (this.fromAddress === null) return true; // Mining reward

    if (!this.signature || this.signature.length === 0) {
      throw new Error("No signature in this transaction");
    }

    const ec = new elliptic.ec("secp256k1");
    const publicKey = ec.keyFromPublic(this.fromAddress, "hex");
    return publicKey.verify(this.calculateHash(), this.signature);
  }
}

// ==================== BLOCK CLASS ====================
class Block {
  public nonce: number;
  public hash: string;

  constructor(
    public timestamp: number,
    public transactions: Transaction[],
    public previousHash: string = "",
    public difficulty: number = 2
  ) {
    this.nonce = 0;
    this.hash = this.calculateHash();
  }

  calculateHash(): string {
    return crypto
      .createHash("sha256")
      .update(
        this.previousHash +
          this.timestamp +
          JSON.stringify(this.transactions) +
          this.nonce +
          this.difficulty
      )
      .digest("hex");
  }

  mineBlock(difficulty: number): void {
    const target = Array(difficulty + 1).join("0");
    while (this.hash.substring(0, difficulty) !== target) {
      this.nonce++;
      this.hash = this.calculateHash();
    }
    console.log(`Block mined: ${this.hash}`);
  }

  hasValidTransactions(): boolean {
    for (const tx of this.transactions) {
      if (!tx.isValid()) {
        return false;
      }
    }
    return true;
  }
}

// ==================== BLOCKCHAIN CLASS ====================
class Blockchain {
  public chain: Block[];
  public pendingTransactions: Transaction[];
  public miningReward: number;
  public difficulty: number;
  public nodes: Set<string>;
  public nfts: Map<string, NFT>;
  public smartContracts: Map<string, SmartContract>;
  public dApps: Map<string, DApp>;

  constructor() {
    this.chain = [this.createGenesisBlock()];
    this.pendingTransactions = [];
    this.miningReward = 100;
    this.difficulty = 2;
    this.nodes = new Set();
    this.nfts = new Map();
    this.smartContracts = new Map();
    this.dApps = new Map();
  }

  createGenesisBlock(): Block {
    return new Block(Date.now(), [], "0");
  }

  getLatestBlock(): Block {
    return this.chain[this.chain.length - 1];
  }

  minePendingTransactions(miningRewardAddress: string): void {
    const rewardTx = new Transaction(
      null,
      miningRewardAddress,
      this.miningReward
    );
    this.pendingTransactions.push(rewardTx);

    const block = new Block(
      Date.now(),
      this.pendingTransactions,
      this.getLatestBlock().hash,
      this.difficulty
    );
    block.mineBlock(this.difficulty);

    console.log("Block successfully mined!");
    this.chain.push(block);

    // Process special transactions (NFTs, Smart Contracts)
    this.processSpecialTransactions(block.transactions);

    this.pendingTransactions = [];
  }

  private processSpecialTransactions(transactions: Transaction[]): void {
    for (const tx of transactions) {
      switch (tx.type) {
        case "nft_mint":
          this.mintNFT(tx);
          break;
        case "nft_transfer":
          this.transferNFT(tx);
          break;
        case "contract_deploy":
          this.deployContract(tx);
          break;
        case "contract_call":
          this.executeContract(tx);
          break;
        case "dapp_register":
          this.registerDApp(tx);
          break;
      }
    }
  }

  addTransaction(transaction: Transaction): void {
    if (!transaction.fromAddress || !transaction.toAddress) {
      throw new Error("Transaction must include from and to address");
    }

    if (!transaction.isValid()) {
      throw new Error("Cannot add invalid transaction to chain");
    }

    // Special transaction processing for immediate execution if needed
    if (transaction.type === "contract_call") {
      // Execute contract calls immediately for simplicity
      this.executeContract(transaction);
    } else {
      this.pendingTransactions.push(transaction);
    }
  }

  getBalanceOfAddress(address: string): number {
    let balance = 0;

    for (const block of this.chain) {
      for (const trans of block.transactions) {
        if (trans.fromAddress === address) {
          balance -= trans.amount;
        }

        if (trans.toAddress === address) {
          balance += trans.amount;
        }
      }
    }

    return balance;
  }

  isChainValid(): boolean {
    for (let i = 1; i < this.chain.length; i++) {
      const currentBlock = this.chain[i];
      const previousBlock = this.chain[i - 1];

      if (!currentBlock.hasValidTransactions()) {
        return false;
      }

      if (currentBlock.hash !== currentBlock.calculateHash()) {
        return false;
      }

      if (currentBlock.previousHash !== previousBlock.hash) {
        return false;
      }
    }
    return true;
  }

  addNode(node: string): void {
    try {
      const url = new URL(node);
      this.nodes.add(url.host);
    } catch (error) {
      console.log("Invalid URL:", node);
    }
  }

  // ==================== NFT METHODS ====================
  mintNFT(transaction: Transaction): void {
    if (transaction.type !== "nft_mint" || !transaction.data) {
      throw new Error("Invalid NFT mint transaction");
    }

    const nftId = crypto
      .createHash("sha256")
      .update(transaction.fromAddress! + Date.now() + Math.random())
      .digest("hex");

    const nft: NFT = {
      id: nftId,
      owner: transaction.toAddress,
      metadata: transaction.data.metadata,
      contractAddress: transaction.data.contractAddress || "none",
    };

    this.nfts.set(nftId, nft);
    console.log(`NFT minted: ${nftId}`);
  }

  transferNFT(transaction: Transaction): void {
    if (transaction.type !== "nft_transfer" || !transaction.data) {
      throw new Error("Invalid NFT transfer transaction");
    }

    const nftId = transaction.data.nftId;
    const nft = this.nfts.get(nftId);

    if (!nft) {
      throw new Error("NFT not found");
    }

    if (nft.owner !== transaction.fromAddress) {
      throw new Error("Only the owner can transfer NFT");
    }

    nft.owner = transaction.toAddress;
    this.nfts.set(nftId, nft);
    console.log(`NFT transferred: ${nftId}`);
  }

  getNFTsByOwner(ownerAddress: string): NFT[] {
    const ownedNFTs: NFT[] = [];
    for (const [id, nft] of this.nfts) {
      if (nft.owner === ownerAddress) {
        ownedNFTs.push(nft);
      }
    }
    return ownedNFTs;
  }

  // ==================== SMART CONTRACT METHODS ====================
  deployContract(transaction: Transaction): void {
    if (transaction.type !== "contract_deploy" || !transaction.data) {
      throw new Error("Invalid contract deployment transaction");
    }

    const contractAddress = crypto
      .createHash("sha256")
      .update(transaction.fromAddress! + Date.now() + transaction.data.code)
      .digest("hex");

    const contract: SmartContract = {
      address: contractAddress,
      code: transaction.data.code,
      storage: new Map(),
      owner: transaction.fromAddress!,
    };

    this.smartContracts.set(contractAddress, contract);
    console.log(`Contract deployed: ${contractAddress}`);
  }

  executeContract(transaction: Transaction): void {
    if (transaction.type !== "contract_call" || !transaction.data) {
      throw new Error("Invalid contract call transaction");
    }

    const contract = this.smartContracts.get(transaction.toAddress);
    if (!contract) {
      throw new Error("Contract not found");
    }

    // Simple contract execution (in a real implementation, you'd use a VM)
    try {
      const functionName = transaction.data.function;
      const args = transaction.data.arguments || [];

      // This is a simplified execution - in reality, you'd use a proper VM
      console.log(
        `Executing contract ${transaction.toAddress}, function: ${functionName}`
      );

      // Store the result in contract storage for demonstration
      contract.storage.set(`last_execution_${Date.now()}`, {
        function: functionName,
        arguments: args,
        caller: transaction.fromAddress,
        result: `Executed at ${new Date().toISOString()}`,
      });

      this.smartContracts.set(transaction.toAddress, contract);
    } catch (error) {
      console.error("Contract execution failed:", error);
    }
  }

  // ==================== DAPP METHODS ====================
  registerDApp(transaction: Transaction): void {
    if (transaction.type !== "dapp_register" || !transaction.data) {
      throw new Error("Invalid DApp registration transaction");
    }

    const dappId = crypto
      .createHash("sha256")
      .update(transaction.data.name + Date.now())
      .digest("hex");

    const dapp: DApp = {
      id: dappId,
      name: transaction.data.name,
      description: transaction.data.description || "",
      contractAddresses: transaction.data.contractAddresses || [],
      frontendUrl: transaction.data.frontendUrl,
    };

    this.dApps.set(dappId, dapp);
    console.log(`DApp registered: ${dapp.name} (${dappId})`);
  }

  getDApps(): DApp[] {
    return Array.from(this.dApps.values());
  }

  // ==================== NETWORK METHODS ====================
  async replaceChain(): Promise<boolean> {
    let maxLength = this.chain.length;
    let newChain: Block[] | null = null;

    for (const node of this.nodes) {
      try {
        const response = await fetch(`http://${node}/chain`);
        if (response.ok) {
          const data = await response.json();
          const chain = data.chain;
          const length = data.length;

          if (length > maxLength && this.isChainValid()) {
            maxLength = length;
            newChain = chain;
          }
        }
      } catch (error) {
        console.log(`Error fetching from node ${node}:`, error);
      }
    }

    if (newChain) {
      this.chain = newChain;
      console.log("Chain replaced");
      return true;
    }

    return false;
  }
}

// ==================== WALLET CLASS ====================
class Wallet {
  public publicKey: string;
  public privateKey: string;

  constructor() {
    const ec = new elliptic.ec("secp256k1");
    const keyPair = ec.genKeyPair();

    this.privateKey = keyPair.getPrivate("hex");
    this.publicKey = keyPair.getPublic("hex");
  }

  getAddress(): string {
    return this.publicKey;
  }

  createTransaction(
    toAddress: string,
    amount: number,
    blockchain: Blockchain,
    data?: any,
    type?: string
  ): Transaction {
    const balance = blockchain.getBalanceOfAddress(this.publicKey);

    if (balance < amount) {
      throw new Error("Not enough balance");
    }

    const transaction = new Transaction(
      this.publicKey,
      toAddress,
      amount,
      undefined,
      data,
      type
    );
    transaction.signTransaction(this.getKeyPair());
    return transaction;
  }

  createNFTMintTransaction(
    toAddress: string,
    metadata: any,
    contractAddress?: string
  ): Transaction {
    const transaction = new Transaction(
      this.publicKey,
      toAddress,
      0, // NFT minting doesn't require currency transfer
      undefined,
      { metadata, contractAddress },
      "nft_mint"
    );
    transaction.signTransaction(this.getKeyPair());
    return transaction;
  }

  createNFTTransferTransaction(toAddress: string, nftId: string): Transaction {
    const transaction = new Transaction(
      this.publicKey,
      toAddress,
      0, // NFT transfer doesn't require currency transfer
      undefined,
      { nftId },
      "nft_transfer"
    );
    transaction.signTransaction(this.getKeyPair());
    return transaction;
  }

  createContractDeployTransaction(code: string): Transaction {
    const contractAddress = crypto
      .createHash("sha256")
      .update(this.publicKey + Date.now() + code)
      .digest("hex");

    const transaction = new Transaction(
      this.publicKey,
      contractAddress,
      0, // Contract deployment doesn't require currency transfer
      undefined,
      { code },
      "contract_deploy"
    );
    transaction.signTransaction(this.getKeyPair());
    return transaction;
  }

  createContractCallTransaction(
    contractAddress: string,
    functionName: string,
    args: any[]
  ): Transaction {
    const transaction = new Transaction(
      this.publicKey,
      contractAddress,
      0, // Contract call might require gas, but simplified here
      undefined,
      { function: functionName, arguments: args },
      "contract_call"
    );
    transaction.signTransaction(this.getKeyPair());
    return transaction;
  }

  createDAppRegisterTransaction(
    name: string,
    description: string,
    contractAddresses: string[],
    frontendUrl?: string
  ): Transaction {
    const transaction = new Transaction(
      this.publicKey,
      "dapp_registry", // Special address for DApp registration
      10, // Registration fee
      undefined,
      { name, description, contractAddresses, frontendUrl },
      "dapp_register"
    );
    transaction.signTransaction(this.getKeyPair());
    return transaction;
  }

  private getKeyPair(): elliptic.ec.KeyPair {
    const ec = new elliptic.ec("secp256k1");
    return ec.keyFromPrivate(this.privateKey);
  }
}

// ==================== P2P SERVER CLASS ====================
class P2PServer {
  private blockchain: Blockchain;
  private sockets: WebSocket[];
  private app: express.Application;
  private server: any;
  private httpServer: any;

  constructor(blockchain: Blockchain) {
    this.blockchain = blockchain;
    this.sockets = [];
    this.app = express();
  }

  start(port: number = 3001): void {
    this.setupExpress(port);
    this.setupWebSocket(port);

    this.httpServer = this.app.listen(port, () => {
      console.log(`HTTP Server listening on port ${port}`);
    });

    console.log(`P2P Server started on port ${port}`);
  }

  stop(): void {
    if (this.httpServer) {
      this.httpServer.close();
      console.log("HTTP Server stopped");
    }

    if (this.server) {
      this.server.close();
      console.log("WebSocket Server stopped");
    }

    this.sockets.forEach((socket) => {
      socket.close();
    });

    this.sockets = [];
  }

  private setupExpress(port: number): void {
    this.app.use(express.json());

    this.app.get("/chain", (req, res) => {
      res.json({
        chain: this.blockchain.chain,
        length: this.blockchain.chain.length,
      });
    });

    this.app.get("/nfts", (req, res) => {
      const owner = req.query.owner as string;
      if (owner) {
        res.json({ nfts: this.blockchain.getNFTsByOwner(owner) });
      } else {
        res.json({ nfts: Array.from(this.blockchain.nfts.values()) });
      }
    });

    this.app.get("/contracts", (req, res) => {
      const address = req.query.address as string;
      if (address) {
        const contract = this.blockchain.smartContracts.get(address);
        res.json({ contract });
      } else {
        res.json({
          contracts: Array.from(this.blockchain.smartContracts.values()),
        });
      }
    });

    this.app.get("/dapps", (req, res) => {
      res.json({ dapps: this.blockchain.getDApps() });
    });

    this.app.post("/transaction", (req, res) => {
      try {
        const transaction = new Transaction(
          req.body.fromAddress,
          req.body.toAddress,
          req.body.amount,
          req.body.signature,
          req.body.data,
          req.body.type
        );

        this.blockchain.addTransaction(transaction);
        this.broadcastTransaction(transaction);
        res.json({ message: "Transaction added successfully" });
      } catch (error) {
        // @ts-ignore
        res.status(400).json({ error: error.message });
      }
    });

    this.app.post("/mine", (req, res) => {
      try {
        this.blockchain.minePendingTransactions(req.body.address);
        this.broadcastMine();
        res.json({
          message: "Block mined successfully",
          block: this.blockchain.getLatestBlock(),
        });
      } catch (error) {
        // @ts-ignore
        res.status(400).json({ error: error.message });
      }
    });

    this.app.post("/nodes", (req, res) => {
      const nodes = req.body.nodes;
      if (nodes && Array.isArray(nodes)) {
        nodes.forEach((node: string) => {
          this.blockchain.addNode(node);
        });
        res.json({ message: "Nodes added successfully" });
      } else {
        res.status(400).json({ error: "Invalid nodes format" });
      }
    });

    this.app.get("/nodes", (req, res) => {
      res.json({ nodes: Array.from(this.blockchain.nodes) });
    });
  }

  private setupWebSocket(port: number): void {
    this.server = new Server({ port: port + 1 });

    this.server.on("connection", (socket: WebSocket) => {
      console.log("New WebSocket connection");
      this.sockets.push(socket);

      // Send our current chain to the new node
      socket.send(
        JSON.stringify({
          type: "CHAIN",
          chain: this.blockchain.chain,
        })
      );
      // @ts-ignore
      socket.on("message", (message: string) => {
        try {
          const data = JSON.parse(message);

          switch (data.type) {
            case "CHAIN":
              this.handleChainResponse(data.chain);
              break;
            case "TRANSACTION":
              this.handleTransaction(data.transaction);
              break;
            case "CLEAR_TRANSACTIONS":
              this.handleClearTransactions();
              break;
          }
        } catch (error) {
          console.log("Error processing WebSocket message:", error);
        }
      });
      // @ts-ignore
      socket.on("close", () => {
        console.log("WebSocket connection closed");
        this.sockets = this.sockets.filter((s) => s !== socket);
      });
    });

    console.log(`WebSocket Server listening on port ${port + 1}`);
  }

  private handleChainResponse(chain: any[]): void {
    if (
      chain.length > this.blockchain.chain.length &&
      this.blockchain.isChainValid()
    ) {
      console.log("Replacing chain with longer valid chain");
      this.blockchain.chain = chain;
      this.broadcastChain();
    }
  }

  private handleTransaction(transaction: Transaction): void {
    try {
      this.blockchain.addTransaction(transaction);
    } catch (error) {
      // @ts-ignore
      console.log("Invalid transaction received:", error.message);
    }
  }

  private handleClearTransactions(): void {
    this.blockchain.pendingTransactions = [];
  }

  private broadcastChain(): void {
    this.sockets.forEach((socket) => {
      socket.send(
        JSON.stringify({
          type: "CHAIN",
          chain: this.blockchain.chain,
        })
      );
    });
  }

  broadcastTransaction(transaction: Transaction): void {
    this.sockets.forEach((socket) => {
      socket.send(
        JSON.stringify({
          type: "TRANSACTION",
          transaction,
        })
      );
    });
  }

  broadcastMine(): void {
    this.sockets.forEach((socket) => {
      socket.send(
        JSON.stringify({
          type: "CLEAR_TRANSACTIONS",
        })
      );
    });
    this.broadcastChain();
  }

  connectToPeers(peers: string[]): void {
    peers.forEach((peer) => {
      try {
        const socket = new WebSocket(peer);
        // @ts-ignore
        socket.on("open", () => {
          console.log("Connected to peer:", peer);
          this.sockets.push(socket);

          // Request the latest chain from the peer
          socket.send(
            JSON.stringify({
              type: "CHAIN_REQUEST",
            })
          );
        });
        // @ts-ignore
        socket.on("message", (message: string) => {
          try {
            const data = JSON.parse(message);

            if (data.type === "CHAIN") {
              this.handleChainResponse(data.chain);
            } else if (data.type === "CHAIN_REQUEST") {
              // Send our chain when requested
              socket.send(
                JSON.stringify({
                  type: "CHAIN",
                  chain: this.blockchain.chain,
                })
              );
            }
          } catch (error) {
            console.log("Error processing peer message:", error);
          }
        });
        // @ts-ignore
        socket.on("error", (error) => {
          console.log("Connection error to peer:", peer, error);
        });
        
        // @ts-ignore
        socket.on("close", () => {
          console.log("Disconnected from peer:", peer);
          this.sockets = this.sockets.filter((s) => s !== socket);
        });
      } catch (error) {
        console.log("Failed to connect to peer:", peer, error);
      }
    });
  }
}

// ==================== CLI CLASS ====================
class BlockchainCLI {
  private rl: readline.Interface;
  private blockchain: Blockchain;
  private p2pServer: P2PServer;
  private wallets: Map<string, Wallet>;

  constructor(blockchain: Blockchain, p2pServer: P2PServer) {
    this.blockchain = blockchain;
    this.p2pServer = p2pServer;
    this.wallets = new Map();

    this.rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
      prompt: "blockchain> ",
    });

    this.setupEventListeners();
  }

  start(): void {
    console.log('Blockchain CLI started. Type "help" for commands.');
    this.rl.prompt();
  }

  stop(): void {
    this.rl.close();
  }

  private setupEventListeners(): void {
    this.rl.on("line", (line) => {
      const input = line.trim().split(" ");
      const command = input[0].toLowerCase();
      const args = input.slice(1);

      this.executeCommand(command, args);
      this.rl.prompt();
    });

    this.rl.on("close", () => {
      console.log("Exiting Blockchain CLI");
      process.exit(0);
    });
  }

  private executeCommand(command: string, args: string[]): void {
    switch (command) {
      case "help":
        this.showHelp();
        break;
      case "createwallet":
        this.createWallet(args);
        break;
      case "listwallets":
        this.listWallets();
        break;
      case "getbalance":
        this.getBalance(args);
        break;
      case "send":
        this.send(args);
        break;
      case "mine":
        this.mine(args);
        break;
      case "printchain":
        this.printChain();
        break;
      case "addnode":
        this.addNode(args);
        break;
      case "listnodes":
        this.listNodes();
        break;
      case "connect":
        this.connectToPeers(args);
        break;
      case "status":
        this.showStatus();
        break;
      case "mintnft":
        this.mintNFT(args);
        break;
      case "transfernft":
        this.transferNFT(args);
        break;
      case "listnfts":
        this.listNFTs(args);
        break;
      case "deploycontract":
        this.deployContract(args);
        break;
      case "callcontract":
        this.callContract(args);
        break;
      case "listcontracts":
        this.listContracts();
        break;
      case "registerdapp":
        this.registerDApp(args);
        break;
      case "listdapps":
        this.listDApps();
        break;
      case "exit":
      case "quit":
        this.stop();
        break;
      default:
        console.log(`Unknown command: ${command}. Type "help" for commands.`);
    }
  }

  private showHelp(): void {
    console.log(`
Available commands:
  help                  - Show this help message
  createwallet [name]   - Create a new wallet with optional name
  listwallets           - List all created wallets
  getbalance <address>  - Get balance of an address
  send <from> <to> <amount> - Send amount from one address to another
  mine <address>        - Mine pending transactions to the given address
  printchain            - Print the entire blockchain
  addnode <node>        - Add a new node to the network
  listnodes             - List all known nodes
  connect <peers...>    - Connect to peer nodes
  status                - Show blockchain status
  mintnft <wallet> <to> <metadata> - Mint a new NFT
  transfernft <wallet> <to> <nftId> - Transfer an NFT
  listnfts [owner]      - List all NFTs or NFTs owned by an address
  deploycontract <wallet> <code> - Deploy a smart contract
  callcontract <wallet> <address> <function> [args] - Call a smart contract function
  listcontracts         - List all deployed contracts
  registerdapp <wallet> <name> <description> <contracts> [url] - Register a DApp
  listdapps             - List all registered DApps
  exit|quit             - Exit the CLI
`);
  }

  private createWallet(args: string[]): void {
    const name = args[0] || `wallet-${this.wallets.size + 1}`;
    const wallet = new Wallet();
    this.wallets.set(name, wallet);

    console.log(`Wallet "${name}" created:`);
    console.log(`  Address: ${wallet.getAddress()}`);
    console.log(`  Private Key: ${wallet.privateKey}`);
    console.log("  IMPORTANT: Save your private key securely!");
  }

  private listWallets(): void {
    if (this.wallets.size === 0) {
      console.log('No wallets created. Use "createwallet" to make one.');
      return;
    }

    console.log("Wallets:");
    this.wallets.forEach((wallet, name) => {
      const balance = this.blockchain.getBalanceOfAddress(wallet.getAddress());
      console.log(`  ${name}: ${wallet.getAddress()} (Balance: ${balance})`);
    });
  }

  private getBalance(args: string[]): void {
    if (args.length < 1) {
      console.log("Usage: getbalance <address>");
      return;
    }

    const address = args[0];
    const balance = this.blockchain.getBalanceOfAddress(address);
    console.log(`Balance of ${address}: ${balance}`);
  }

  private send(args: string[]): void {
    if (args.length < 3) {
      console.log("Usage: send <from> <to> <amount>");
      return;
    }

    const from = args[0];
    const to = args[1];
    const amount = parseFloat(args[2]);

    if (isNaN(amount) || amount <= 0) {
      console.log("Amount must be a positive number");
      return;
    }

    try {
      const wallet = this.wallets.get(from);
      if (!wallet) {
        console.log(`Wallet "${from}" not found. Use "createwallet" first.`);
        return;
      }

      const transaction = wallet.createTransaction(to, amount, this.blockchain);
      this.blockchain.addTransaction(transaction);
      this.p2pServer.broadcastTransaction(transaction);
      console.log("Transaction created and broadcasted successfully");
    } catch (error) {
      // @ts-ignore
      console.log("Error creating transaction:", error.message);
    }
  }

  private mine(args: string[]): void {
    if (args.length < 1) {
      console.log("Usage: mine <address>");
      return;
    }

    const address = args[0];

    try {
      console.log("Mining started...");
      this.blockchain.minePendingTransactions(address);
      this.p2pServer.broadcastMine();
      console.log("Mining completed. New block added to the chain.");
    } catch (error) {
      // @ts-ignore
      console.log("Error mining block:", error.message);
    }
  }

  private printChain(): void {
    console.log(JSON.stringify(this.blockchain.chain, null, 2));
  }

  private addNode(args: string[]): void {
    if (args.length < 1) {
      console.log("Usage: addnode <node_url>");
      return;
    }

    const node = args[0];
    this.blockchain.addNode(node);
    console.log(`Node ${node} added successfully`);
  }

  private listNodes(): void {
    const nodes = Array.from(this.blockchain.nodes);
    if (nodes.length === 0) {
      console.log('No nodes known. Use "addnode" to add nodes.');
      return;
    }

    console.log("Known nodes:");
    nodes.forEach((node) => {
      console.log(`  ${node}`);
    });
  }

  private connectToPeers(args: string[]): void {
    if (args.length < 1) {
      console.log("Usage: connect <peer1> [peer2] ...");
      return;
    }

    this.p2pServer.connectToPeers(args);
    console.log("Connecting to peers...");
  }

  private showStatus(): void {
    console.log("Blockchain Status:");
    console.log(`  Blocks: ${this.blockchain.chain.length}`);
    console.log(
      `  Pending Transactions: ${this.blockchain.pendingTransactions.length}`
    );
    console.log(`  Difficulty: ${this.blockchain.difficulty}`);
    console.log(`  Mining Reward: ${this.blockchain.miningReward}`);
    console.log(`  Valid: ${this.blockchain.isChainValid() ? "Yes" : "No"}`);
    console.log(`  NFTs: ${this.blockchain.nfts.size}`);
    console.log(`  Smart Contracts: ${this.blockchain.smartContracts.size}`);
    console.log(`  DApps: ${this.blockchain.dApps.size}`);

    const nodes = Array.from(this.blockchain.nodes);
    console.log(`  Known Nodes: ${nodes.length}`);
  }

  private mintNFT(args: string[]): void {
    if (args.length < 3) {
      console.log("Usage: mintnft <wallet> <to> <metadata>");
      return;
    }

    const walletName = args[0];
    const toAddress = args[1];
    const metadata = args[2];

    try {
      const wallet = this.wallets.get(walletName);
      if (!wallet) {
        console.log(`Wallet "${walletName}" not found.`);
        return;
      }

      const transaction = wallet.createNFTMintTransaction(toAddress, metadata);
      this.blockchain.addTransaction(transaction);
      this.p2pServer.broadcastTransaction(transaction);
      console.log("NFT mint transaction created and broadcasted");
    } catch (error) {
      // @ts-ignore
      console.log("Error minting NFT:", error.message);
    }
  }

  private transferNFT(args: string[]): void {
    if (args.length < 3) {
      console.log("Usage: transfernft <wallet> <to> <nftId>");
      return;
    }

    const walletName = args[0];
    const toAddress = args[1];
    const nftId = args[2];

    try {
      const wallet = this.wallets.get(walletName);
      if (!wallet) {
        console.log(`Wallet "${walletName}" not found.`);
        return;
      }

      const transaction = wallet.createNFTTransferTransaction(toAddress, nftId);
      this.blockchain.addTransaction(transaction);
      this.p2pServer.broadcastTransaction(transaction);
      console.log("NFT transfer transaction created and broadcasted");
    } catch (error) {
      // @ts-ignore
      console.log("Error transferring NFT:", error.message);
    }
  }

  private listNFTs(args: string[]): void {
    const owner = args[0];
    const nfts = owner
      ? this.blockchain.getNFTsByOwner(owner)
      : Array.from(this.blockchain.nfts.values());

    if (nfts.length === 0) {
      console.log("No NFTs found.");
      return;
    }

    console.log("NFTs:");
    nfts.forEach((nft) => {
      console.log(`  ID: ${nft.id}`);
      console.log(`    Owner: ${nft.owner}`);
      console.log(`    Metadata: ${JSON.stringify(nft.metadata)}`);
      console.log(`    Contract: ${nft.contractAddress}`);
      console.log("  ---");
    });
  }

  private deployContract(args: string[]): void {
    if (args.length < 2) {
      console.log("Usage: deploycontract <wallet> <code>");
      return;
    }

    const walletName = args[0];
    const code = args[1];

    try {
      const wallet = this.wallets.get(walletName);
      if (!wallet) {
        console.log(`Wallet "${walletName}" not found.`);
        return;
      }

      const transaction = wallet.createContractDeployTransaction(code);
      this.blockchain.addTransaction(transaction);
      this.p2pServer.broadcastTransaction(transaction);
      console.log("Contract deployment transaction created and broadcasted");
    } catch (error) {
      // @ts-ignore
      console.log("Error deploying contract:", error.message);
    }
  }

  private callContract(args: string[]): void {
    if (args.length < 3) {
      console.log("Usage: callcontract <wallet> <address> <function> [args]");
      return;
    }

    const walletName = args[0];
    const contractAddress = args[1];
    const functionName = args[2];
    const functionArgs = args.slice(3);

    try {
      const wallet = this.wallets.get(walletName);
      if (!wallet) {
        console.log(`Wallet "${walletName}" not found.`);
        return;
      }

      const transaction = wallet.createContractCallTransaction(
        contractAddress,
        functionName,
        functionArgs
      );
      this.blockchain.addTransaction(transaction);
      this.p2pServer.broadcastTransaction(transaction);
      console.log("Contract call transaction created and broadcasted");
    } catch (error) {
      // @ts-ignore
      console.log("Error calling contract:", error.message);
    }
  }

  private listContracts(): void {
    const contracts = Array.from(this.blockchain.smartContracts.values());

    if (contracts.length === 0) {
      console.log("No contracts deployed.");
      return;
    }

    console.log("Contracts:");
    contracts.forEach((contract) => {
      console.log(`  Address: ${contract.address}`);
      console.log(`    Owner: ${contract.owner}`);
      console.log(`    Code: ${contract.code}`);
      console.log(`    Storage entries: ${contract.storage.size}`);
      console.log("  ---");
    });
  }

  private registerDApp(args: string[]): void {
    if (args.length < 4) {
      console.log(
        "Usage: registerdapp <wallet> <name> <description> <contracts> [url]"
      );
      return;
    }

    const walletName = args[0];
    const name = args[1];
    const description = args[2];
    const contracts = args[3].split(",");
    const url = args[4];

    try {
      const wallet = this.wallets.get(walletName);
      if (!wallet) {
        console.log(`Wallet "${walletName}" not found.`);
        return;
      }

      const transaction = wallet.createDAppRegisterTransaction(
        name,
        description,
        contracts,
        url
      );
      this.blockchain.addTransaction(transaction);
      this.p2pServer.broadcastTransaction(transaction);
      console.log("DApp registration transaction created and broadcasted");
    } catch (error) {
      // @ts-ignore
      console.log("Error registering DApp:", error.message);
    }
  }

  private listDApps(): void {
    const dapps = this.blockchain.getDApps();

    if (dapps.length === 0) {
      console.log("No DApps registered.");
      return;
    }

    console.log("DApps:");
    dapps.forEach((dapp) => {
      console.log(`  ID: ${dapp.id}`);
      console.log(`    Name: ${dapp.name}`);
      console.log(`    Description: ${dapp.description}`);
      console.log(`    Contracts: ${dapp.contractAddresses.join(", ")}`);
      if (dapp.frontendUrl) {
        console.log(`    Frontend: ${dapp.frontendUrl}`);
      }
      console.log("  ---");
    });
  }
}

// ==================== MAIN APPLICATION ====================
const program = new Command();

program
  .version("1.0.0")
  .description("Advanced Blockchain with Smart Contracts, NFTs, and DApps");

program
  .command("start")
  .description("Start the blockchain server")
  .option("-p, --port <number>", "Port to listen on", "3001")
  .option("--peers [peers...]", "Peers to connect to")
  .action((options) => {
    const blockchain = new Blockchain();
    const p2pServer = new P2PServer(blockchain);

    // Start the server
    const port = parseInt(options.port);
    p2pServer.start(port);

    // Connect to peers if provided
    if (options.peers && options.peers.length > 0) {
      p2pServer.connectToPeers(options.peers);
    }

    // Start the CLI
    const cli = new BlockchainCLI(blockchain, p2pServer);
    cli.start();
  });

program
  .command("createwallet")
  .description("Create a new wallet (without starting server)")
  .action(() => {
    const wallet = new Wallet();
    console.log("New wallet created:");
    console.log("Public key:", wallet.publicKey);
    console.log("Private key:", wallet.privateKey);
    console.log("Address:", wallet.getAddress());
  });

program.parse(process.argv);

// If no command provided, show help
if (process.argv.length === 2) {
  program.help();
}
