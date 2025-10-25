// netchain.ts - NetChain Blockchain Implementation
import crypto from "crypto";
import elliptic from "elliptic";
import { Server } from "ws";
import express from "express";
import { Command } from "commander";
import readline from "readline";
import * as bip39 from "bip39";

// Initialize elliptic curve
const ec = new elliptic.ec("secp256k1");

// ==================== TYPES AND INTERFACES ====================
interface WalletData {
  name: string;
  address: string;
  encryptedPrivateKey: string;
  mnemonic: string;
}

// ==================== TRANSACTION CLASS ====================
class Transaction {
  constructor(
    public fromAddress: string | null,
    public toAddress: string,
    public amount: number, // in base units (1000 base units = 1 NetCoin)
    public signature?: string,
    public data?: any
  ) {}

  calculateHash(): string {
    return crypto
      .createHash("sha256")
      .update(
        this.fromAddress +
          this.toAddress +
          this.amount +
          JSON.stringify(this.data)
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
  public walletRegistry: Map<string, string>; // name -> address mapping
  public maxSupply: number;

  constructor() {
    this.chain = [this.createGenesisBlock()];
    this.pendingTransactions = [];
    this.miningReward = 100000; // 100 NetCoins in base units (100 * 1000)
    this.difficulty = 2;
    this.nodes = new Set();
    this.walletRegistry = new Map();
    this.maxSupply = 10000000000; // 10 million NetCoins in base units (10,000,000 * 1000)
  }

  createGenesisBlock(): Block {
    return new Block(Date.now(), [], "0");
  }

  getLatestBlock(): Block {
    return this.chain[this.chain.length - 1];
  }

  getTotalSupply(): number {
    // Calculate total supply in base units
    return (this.chain.length - 1) * this.miningReward;
  }

  getRemainingSupply(): number {
    return this.maxSupply - this.getTotalSupply();
  }

  minePendingTransactions(miningRewardAddress: string): void {
    // Check if we've reached max supply
    const remainingSupply = this.getRemainingSupply();
    if (remainingSupply <= 0) {
      console.log("Max supply reached. No more coins can be mined.");
      return;
    }

    // Calculate actual reward (might be less if we're near max supply)
    const actualReward = Math.min(this.miningReward, remainingSupply);

    const rewardTx = new Transaction(null, miningRewardAddress, actualReward);
    this.pendingTransactions.push(rewardTx);

    const block = new Block(
      Date.now(),
      this.pendingTransactions,
      this.getLatestBlock().hash,
      this.difficulty
    );
    block.mineBlock(this.difficulty);

    console.log("Block successfully mined!");
    console.log(
      `Reward: ${actualReward} base units (${actualReward / 1000} NetCoins)`
    );
    this.chain.push(block);

    this.pendingTransactions = [];
  }

  addTransaction(transaction: Transaction): void {
    if (!transaction.fromAddress || !transaction.toAddress) {
      throw new Error("Transaction must include from and to address");
    }

    if (!transaction.isValid()) {
      throw new Error("Cannot add invalid transaction to chain");
    }

    // Check if sender has enough balance
    const balance = this.getBalanceOfAddress(transaction.fromAddress);
    if (balance < transaction.amount) {
      throw new Error("Not enough balance");
    }

    this.pendingTransactions.push(transaction);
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

  registerWalletName(name: string, address: string): void {
    if (this.walletRegistry.has(name)) {
      throw new Error("Wallet name already taken");
    }
    this.walletRegistry.set(name, address);
  }

  getAddressByName(name: string): string | undefined {
    return this.walletRegistry.get(name);
  }

  addNode(node: string): void {
    try {
      const url = new URL(node);
      this.nodes.add(url.host);
    } catch (error) {
      console.log("Invalid URL:", node);
    }
  }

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
  public mnemonic: string;
  public name: string;

  constructor(name: string, password?: string) {
    this.name = name;

    // Generate mnemonic
    this.mnemonic = bip39.generateMnemonic();

    // Generate key pair from mnemonic
    const seed = bip39.mnemonicToSeedSync(this.mnemonic);
    const derivedPrivateKey = crypto
      .createHash("sha256")
      .update(seed)
      .digest("hex");

    const keyPair = ec.keyFromPrivate(derivedPrivateKey);
    this.privateKey = keyPair.getPrivate("hex");
    this.publicKey = keyPair.getPublic("hex");

    // Encrypt private key if password is provided
    if (password) {
      this.privateKey = this.encryptPrivateKey(this.privateKey, password);
    }
  }

  private encryptPrivateKey(privateKey: string, password: string): string {
    const cipher = crypto.createCipheriv("aes-256-cbc", password, null);
    let encrypted = cipher.update(privateKey, "utf8", "hex");
    encrypted += cipher.final("hex");
    return encrypted;
  }

  decryptPrivateKey(password: string): string {
    try {
      const decipher = crypto.createDecipheriv("aes-256-cbc", password, null);
      let decrypted = decipher.update(this.privateKey, "hex", "utf8");
      decrypted += decipher.final("utf8");
      return decrypted;
    } catch (error) {
      throw new Error("Invalid password");
    }
  }

  getAddress(): string {
    return this.publicKey;
  }

  createTransaction(
    toAddress: string,
    amount: number,
    blockchain: Blockchain,
    password?: string
  ): Transaction {
    const balance = blockchain.getBalanceOfAddress(this.publicKey);

    if (balance < amount) {
      throw new Error("Not enough balance");
    }

    // Decrypt private key if password is provided
    let privateKeyToUse = this.privateKey;
    if (password) {
      privateKeyToUse = this.decryptPrivateKey(password);
    }

    const keyPair = ec.keyFromPrivate(privateKeyToUse);
    const transaction = new Transaction(this.publicKey, toAddress, amount);
    transaction.signTransaction(keyPair);
    return transaction;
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

    this.app.get("/supply", (req, res) => {
      res.json({
        totalSupply: this.blockchain.getTotalSupply(),
        maxSupply: this.blockchain.maxSupply,
        remainingSupply: this.blockchain.getRemainingSupply(),
      });
    });

    this.app.get("/balance/:address", (req, res) => {
      const balance = this.blockchain.getBalanceOfAddress(req.params.address);
      res.json({ balance, balanceInNetCoins: balance / 1000 });
    });

    this.app.post("/transaction", (req, res) => {
      try {
        const transaction = new Transaction(
          req.body.fromAddress,
          req.body.toAddress,
          req.body.amount,
          req.body.signature,
          req.body.data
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
        //  @ts-ignore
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

    this.app.get("/wallets", (req, res) => {
      res.json({
        wallets: Array.from(this.blockchain.walletRegistry.entries()),
      });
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
      prompt: "netchain> ",
    });

    this.setupEventListeners();
  }

  start(): void {
    console.log('NetChain CLI started. Type "help" for commands.');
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
      console.log("Exiting NetChain CLI");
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
      case "supply":
        this.showSupply();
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
  createwallet <name> [password] - Create a new wallet with optional password
  listwallets           - List all created wallets
  getbalance <name|address> - Get balance of a wallet
  send <from> <to> <amount> - Send amount from one wallet to another
  mine <name|address>   - Mine pending transactions to the given address
  printchain            - Print the entire blockchain
  addnode <node>        - Add a new node to the network
  listnodes             - List all known nodes
  connect <peers...>    - Connect to peer nodes
  status                - Show blockchain status
  supply                - Show total and remaining supply
  exit|quit             - Exit the CLI
`);
  }

  private createWallet(args: string[]): void {
    if (args.length < 1) {
      console.log("Usage: createwallet <name> [password]");
      return;
    }

    const name = args[0];
    const password = args[1];

    try {
      // Check if name is already taken
      if (this.blockchain.getAddressByName(name)) {
        console.log(`Name "${name}" is already taken.`);
        return;
      }

      const wallet = new Wallet(name, password);
      this.wallets.set(name, wallet);

      // Register the wallet name with the blockchain
      this.blockchain.registerWalletName(name, wallet.getAddress());

      console.log(`Wallet "${name}" created:`);
      console.log(`  Address: ${wallet.getAddress()}`);
      console.log(`  Mnemonic: ${wallet.mnemonic}`);
      console.log("  IMPORTANT: Save your mnemonic phrase securely!");
      if (password) {
        console.log("  Private key is encrypted with your password.");
      }
    } catch (error) {
      // @ts-ignore
      console.log("Error creating wallet:", error.message);
    }
  }

  private listWallets(): void {
    if (this.wallets.size === 0) {
      console.log('No wallets created. Use "createwallet" to make one.');
      return;
    }

    console.log("Wallets:");
    this.wallets.forEach((wallet, name) => {
      const balance = this.blockchain.getBalanceOfAddress(wallet.getAddress());
      console.log(
        `  ${name}: ${wallet.getAddress()} (Balance: ${
          balance / 1000
        } NetCoins)`
      );
    });
  }

  private getBalance(args: string[]): void {
    if (args.length < 1) {
      console.log("Usage: getbalance <name|address>");
      return;
    }

    let address = args[0];

    // Check if it's a wallet name
    const resolvedAddress = this.blockchain.getAddressByName(address);
    if (resolvedAddress) {
      address = resolvedAddress;
    }

    const balance = this.blockchain.getBalanceOfAddress(address);
    console.log(`Balance: ${balance} base units (${balance / 1000} NetCoins)`);
  }

  private send(args: string[]): void {
    if (args.length < 3) {
      console.log("Usage: send <from> <to> <amount>");
      return;
    }

    const from = args[0];
    const to = args[1];
    const amount = parseFloat(args[2]) * 1000; // Convert NetCoins to base units

    if (isNaN(amount) || amount <= 0) {
      console.log("Amount must be a positive number");
      return;
    }

    try {
      // Resolve sender address (could be a name or address)
      let fromAddress = this.blockchain.getAddressByName(from);
      if (!fromAddress) {
        fromAddress = from; // Assume it's an address if not found in names
      }

      // Resolve recipient address
      let toAddress = this.blockchain.getAddressByName(to);
      if (!toAddress) {
        toAddress = to; // Assume it's an address if not found in names
      }

      // Find the sender wallet
      let wallet: Wallet | undefined;
      this.wallets.forEach((w, name) => {
        if (w.getAddress() === fromAddress) {
          wallet = w;
        }
      });

      if (!wallet) {
        console.log(
          `Wallet for "${from}" not found. You need to have the wallet in your CLI to send transactions.`
        );
        return;
      }

      // Ask for password if wallet was created with one
      this.rl.question("Enter wallet password (if any): ", (password) => {
        try {
          const transaction = wallet!.createTransaction(
            toAddress,
            amount,
            this.blockchain,
            password || undefined
          );
          this.blockchain.addTransaction(transaction);
          this.p2pServer.broadcastTransaction(transaction);
          console.log("Transaction created and broadcasted successfully");
          this.rl.prompt();
        } catch (error) {
          // @ts-ignore
          console.log("Error creating transaction:", error.message);
          this.rl.prompt();
        }
      });
    } catch (error) {
      // @ts-ignore
      console.log("Error sending transaction:", error.message);
    }
  }

  private mine(args: string[]): void {
    if (args.length < 1) {
      console.log("Usage: mine <name|address>");
      return;
    }

    let address = args[0];

    // Check if it's a wallet name
    const resolvedAddress = this.blockchain.getAddressByName(address);
    if (resolvedAddress) {
      address = resolvedAddress;
    }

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
    console.log("NetChain Status:");
    console.log(`  Blocks: ${this.blockchain.chain.length}`);
    console.log(
      `  Pending Transactions: ${this.blockchain.pendingTransactions.length}`
    );
    console.log(`  Difficulty: ${this.blockchain.difficulty}`);
    console.log(
      `  Mining Reward: ${this.blockchain.miningReward} base units (${
        this.blockchain.miningReward / 1000
      } NetCoins)`
    );
    console.log(`  Valid: ${this.blockchain.isChainValid() ? "Yes" : "No"}`);

    const nodes = Array.from(this.blockchain.nodes);
    console.log(`  Known Nodes: ${nodes.length}`);

    const totalSupply = this.blockchain.getTotalSupply();
    const remainingSupply = this.blockchain.getRemainingSupply();
    console.log(
      `  Total Supply: ${totalSupply} base units (${
        totalSupply / 1000
      } NetCoins)`
    );
    console.log(
      `  Remaining Supply: ${remainingSupply} base units (${
        remainingSupply / 1000
      } NetCoins)`
    );
  }

  private showSupply(): void {
    const totalSupply = this.blockchain.getTotalSupply();
    const remainingSupply = this.blockchain.getRemainingSupply();
    const maxSupply = this.blockchain.maxSupply;

    console.log("NetCoin Supply:");
    console.log(
      `  Total: ${totalSupply} base units (${totalSupply / 1000} NetCoins)`
    );
    console.log(
      `  Remaining: ${remainingSupply} base units (${
        remainingSupply / 1000
      } NetCoins)`
    );
    console.log(
      `  Max: ${maxSupply} base units (${maxSupply / 1000} NetCoins)`
    );
    console.log(`  Progress: ${((totalSupply / maxSupply) * 100).toFixed(2)}%`);
  }
}

// ==================== MAIN APPLICATION ====================
const program = new Command();

program.version("1.0.0").description("NetChain Blockchain with Capped Supply");

program
  .command("start")
  .description("Start the NetChain server")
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
  .command("createwallet <name> [password]")
  .description("Create a new wallet (without starting server)")
  .action((name, password) => {
    const blockchain = new Blockchain();
    try {
      const wallet = new Wallet(name, password);
      blockchain.registerWalletName(name, wallet.getAddress());

      console.log(`Wallet "${name}" created:`);
      console.log(`  Address: ${wallet.getAddress()}`);
      console.log(`  Mnemonic: ${wallet.mnemonic}`);
      console.log("  IMPORTANT: Save your mnemonic phrase securely!");
      if (password) {
        console.log("  Private key is encrypted with your password.");
      }
    } catch (error) {
      // @ts-ignore
      console.log("Error creating wallet:", error.message);
    }
  });

program.parse(process.argv);

// If no command provided, show help
if (process.argv.length === 2) {
  program.help();
}
