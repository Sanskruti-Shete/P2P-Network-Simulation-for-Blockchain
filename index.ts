// main.ts - Complete blockchain implementation
import crypto from 'crypto';
import elliptic from 'elliptic';
import { Server } from 'ws';
import express from 'express';
import { Command } from 'commander';

// Part 1: Genesis Block and Core Structure
class Transaction {
  constructor(
    public fromAddress: string | null,
    public toAddress: string,
    public amount: number,
    public signature?: string
  ) {}

  calculateHash(): string {
    return crypto
      .createHash('sha256')
      .update(this.fromAddress + this.toAddress + this.amount)
      .digest('hex');
  }

  signTransaction(signingKey: elliptic.ec.KeyPair) {
    if (signingKey.getPublic('hex') !== this.fromAddress) {
      throw new Error('You cannot sign transactions for other wallets!');
    }

    const hashTx = this.calculateHash();
    const sig = signingKey.sign(hashTx, 'base64');
    this.signature = sig.toDER('hex');
  }

  isValid(): boolean {
    if (this.fromAddress === null) return true; // Mining reward

    if (!this.signature || this.signature.length === 0) {
      throw new Error('No signature in this transaction');
    }

    const ec = new elliptic.ec('secp256k1');
    const publicKey = ec.keyFromPublic(this.fromAddress, 'hex');
    return publicKey.verify(this.calculateHash(), this.signature);
  }
}

class Block {
  public nonce: number;
  public hash: string;

  constructor(
    public timestamp: number,
    public transactions: Transaction[],
    public previousHash: string = '',
    public difficulty: number = 2
  ) {
    this.nonce = 0;
    this.hash = this.calculateHash();
  }

  calculateHash(): string {
    return crypto
      .createHash('sha256')
      .update(
        this.previousHash +
          this.timestamp +
          JSON.stringify(this.transactions) +
          this.nonce +
          this.difficulty
      )
      .digest('hex');
  }

  mineBlock(difficulty: number) {
    const target = Array(difficulty + 1).join('0');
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

class Blockchain {
  public chain: Block[];
  public pendingTransactions: Transaction[];
  public miningReward: number;
  public difficulty: number;
  public nodes: Set<string>;

  constructor() {
    this.chain = [this.createGenesisBlock()];
    this.pendingTransactions = [];
    this.miningReward = 100;
    this.difficulty = 2;
    this.nodes = new Set();
  }

  createGenesisBlock(): Block {
    return new Block(Date.now(), [], '0');
  }

  getLatestBlock(): Block {
    return this.chain[this.chain.length - 1];
  }

  minePendingTransactions(miningRewardAddress: string) {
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

    console.log('Block successfully mined!');
    this.chain.push(block);

    this.pendingTransactions = [];
  }

  addTransaction(transaction: Transaction) {
    if (!transaction.fromAddress || !transaction.toAddress) {
      throw new Error('Transaction must include from and to address');
    }

    if (!transaction.isValid()) {
      throw new Error('Cannot add invalid transaction to chain');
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

  addNode(node: string) {
    try {
      const url = new URL(node);
      this.nodes.add(url.host);
    } catch (error) {
      console.log('Invalid URL:', node);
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
      console.log('Chain replaced');
      return true;
    }

    return false;
  }
}

// Part 3: Wallets
class Wallet {
  public publicKey: string;
  public privateKey: string;

  constructor() {
    const ec = new elliptic.ec('secp256k1');
    const keyPair = ec.genKeyPair();

    this.privateKey = keyPair.getPrivate('hex');
    this.publicKey = keyPair.getPublic('hex');
  }

  getAddress(): string {
    return this.publicKey;
  }

  createTransaction(toAddress: string, amount: number, blockchain: Blockchain): Transaction {
    const balance = blockchain.getBalanceOfAddress(this.publicKey);
    
    if (balance < amount) {
      throw new Error('Not enough balance');
    }

    const transaction = new Transaction(this.publicKey, toAddress, amount);
    transaction.signTransaction(this.getKeyPair());
    return transaction;
  }

  private getKeyPair(): elliptic.ec.KeyPair {
    const ec = new elliptic.ec('secp256k1');
    return ec.keyFromPrivate(this.privateKey);
  }
}

// Part 4: P2P Network
class P2PServer {
  private blockchain: Blockchain;
  private sockets: WebSocket[];
  private app: express.Application;
  private server: any;

  constructor(blockchain: Blockchain, port: number) {
    this.blockchain = blockchain;
    this.sockets = [];
    this.app = express();
    this.setupExpress(port);
    this.setupWebSocket(port);
  }

  private setupExpress(port: number) {
    this.app.use(express.json());

    this.app.get('/chain', (req, res) => {
      res.json({
        chain: this.blockchain.chain,
        length: this.blockchain.chain.length
      });
    });

    this.app.post('/transaction', (req, res) => {
      const transaction = req.body;
      this.blockchain.addTransaction(transaction);
      this.broadcastTransaction(transaction);
      res.json({ message: 'Transaction added successfully' });
    });

    this.app.post('/mine', (req, res) => {
      const block = this.blockchain.minePendingTransactions(req.body.address);
      this.broadcastMine();
      res.json({ message: 'Block mined successfully', block });
    });

    this.app.post('/nodes', (req, res) => {
      const nodes = req.body.nodes;
      nodes.forEach((node: string) => {
        this.blockchain.addNode(node);
      });

      res.json({ message: 'Nodes added successfully' });
    });

    this.app.listen(port, () => {
      console.log(`Listening on port ${port}`);
    });
  }

  private setupWebSocket(port: number) {
    this.server = new Server({ port: port + 1 });

    this.server.on('connection', (socket: WebSocket) => {
      console.log('New connection');
      this.sockets.push(socket);
      // @ts-ignore
      socket.on('message', (message: string) => {
        const data = JSON.parse(message);
        
        switch (data.type) {
          case 'CHAIN':
            this.handleChainResponse(data.chain);
            break;
          case 'TRANSACTION':
            this.handleTransaction(data.transaction);
            break;
          case 'CLEAR_TRANSACTIONS':
            this.handleClearTransactions();
            break;
        }
      });
    });
  }

  private handleChainResponse(chain: Block[]) {
    if (chain.length > this.blockchain.chain.length && this.blockchain.isChainValid()) {
      this.blockchain.chain = chain;
      this.broadcastChain();
    }
  }

  private handleTransaction(transaction: Transaction) {
    this.blockchain.addTransaction(transaction);
  }

  private handleClearTransactions() {
    this.blockchain.pendingTransactions = [];
  }

  private broadcastChain() {
    this.sockets.forEach(socket => {
      socket.send(JSON.stringify({
        type: 'CHAIN',
        chain: this.blockchain.chain
      }));
    });
  }

  broadcastTransaction(transaction: Transaction) {
    this.sockets.forEach(socket => {
      socket.send(JSON.stringify({
        type: 'TRANSACTION',
        transaction
      }));
    });
  }

  broadcastMine() {
    this.sockets.forEach(socket => {
      socket.send(JSON.stringify({
        type: 'CLEAR_TRANSACTIONS'
      }));
      this.broadcastChain();
    });
  }

  connectToPeers(peers: string[]) {
    peers.forEach(peer => {
      const socket = new WebSocket(peer);
      // @ts-ignore
      socket.on("open", () => {
        this.sockets.push(socket);
        console.log("Connected to peer:", peer);
      });
      // @ts-ignore
      socket.on("error", () => {
        console.log("Connection failed to peer:", peer);
      });
    });
  }
}

// Part 5: CLI Interface
function setupCLI(blockchain: Blockchain, p2pServer: P2PServer) {
  const program = new Command();

  program
    .version('1.0.0')
    .description('Simple Blockchain CLI');

  program
    .command('createwallet')
    .description('Create a new wallet')
    .action(() => {
      const wallet = new Wallet();
      console.log('New wallet created:');
      console.log('Public key:', wallet.publicKey);
      console.log('Private key:', wallet.privateKey);
    });

  program
    .command('getbalance <address>')
    .description('Get balance of an address')
    .action((address) => {
      const balance = blockchain.getBalanceOfAddress(address);
      console.log(`Balance of ${address}: ${balance}`);
    });

  program
    .command('send <from> <to> <amount>')
    .description('Send amount from one address to another')
    .action((from, to, amount) => {
      const transaction = new Transaction(from, to, parseInt(amount));
      blockchain.addTransaction(transaction);
      p2pServer.broadcastTransaction(transaction);
      console.log('Transaction added successfully');
    });

  program
    .command('mine <address>')
    .description('Mine pending transactions')
    .action((address) => {
      blockchain.minePendingTransactions(address);
      p2pServer.broadcastMine();
      console.log('Mining completed');
    });

  program
    .command('printchain')
    .description('Print the entire blockchain')
    .action(() => {
      console.log(JSON.stringify(blockchain.chain, null, 2));
    });

  program
    .command('addnode <node>')
    .description('Add a new node to the network')
    .action((node) => {
      blockchain.addNode(node);
      console.log(`Node ${node} added successfully`);
    });

  program.parse(process.argv);
}

// Main execution
if (require.main === module) {
  const blockchain = new Blockchain();
  const p2pServer = new P2PServer(blockchain, 3001);
  
  // Connect to peers if provided
  if (process.argv.length > 2 && process.argv[2] === 'connect') {
    const peers = process.argv.slice(3);
    p2pServer.connectToPeers(peers);
  }
  
  setupCLI(blockchain, p2pServer);
}

export { Blockchain, Transaction, Block, Wallet, P2PServer };