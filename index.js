"use strict";
var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
var __generator = (this && this.__generator) || function (thisArg, body) {
    var _ = { label: 0, sent: function() { if (t[0] & 1) throw t[1]; return t[1]; }, trys: [], ops: [] }, f, y, t, g = Object.create((typeof Iterator === "function" ? Iterator : Object).prototype);
    return g.next = verb(0), g["throw"] = verb(1), g["return"] = verb(2), typeof Symbol === "function" && (g[Symbol.iterator] = function() { return this; }), g;
    function verb(n) { return function (v) { return step([n, v]); }; }
    function step(op) {
        if (f) throw new TypeError("Generator is already executing.");
        while (g && (g = 0, op[0] && (_ = 0)), _) try {
            if (f = 1, y && (t = op[0] & 2 ? y["return"] : op[0] ? y["throw"] || ((t = y["return"]) && t.call(y), 0) : y.next) && !(t = t.call(y, op[1])).done) return t;
            if (y = 0, t) op = [op[0] & 2, t.value];
            switch (op[0]) {
                case 0: case 1: t = op; break;
                case 4: _.label++; return { value: op[1], done: false };
                case 5: _.label++; y = op[1]; op = [0]; continue;
                case 7: op = _.ops.pop(); _.trys.pop(); continue;
                default:
                    if (!(t = _.trys, t = t.length > 0 && t[t.length - 1]) && (op[0] === 6 || op[0] === 2)) { _ = 0; continue; }
                    if (op[0] === 3 && (!t || (op[1] > t[0] && op[1] < t[3]))) { _.label = op[1]; break; }
                    if (op[0] === 6 && _.label < t[1]) { _.label = t[1]; t = op; break; }
                    if (t && _.label < t[2]) { _.label = t[2]; _.ops.push(op); break; }
                    if (t[2]) _.ops.pop();
                    _.trys.pop(); continue;
            }
            op = body.call(thisArg, _);
        } catch (e) { op = [6, e]; y = 0; } finally { f = t = 0; }
        if (op[0] & 5) throw op[1]; return { value: op[0] ? op[1] : void 0, done: true };
    }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.P2PServer = exports.Wallet = exports.Block = exports.Transaction = exports.Blockchain = void 0;
// main.ts - Complete blockchain implementation
var crypto_1 = require("crypto");
var elliptic_1 = require("elliptic");
var ws_1 = require("ws");
var express_1 = require("express");
var commander_1 = require("commander");
// Part 1: Genesis Block and Core Structure
var Transaction = /** @class */ (function () {
    function Transaction(fromAddress, toAddress, amount, signature) {
        this.fromAddress = fromAddress;
        this.toAddress = toAddress;
        this.amount = amount;
        this.signature = signature;
    }
    Transaction.prototype.calculateHash = function () {
        return crypto_1.default
            .createHash('sha256')
            .update(this.fromAddress + this.toAddress + this.amount)
            .digest('hex');
    };
    Transaction.prototype.signTransaction = function (signingKey) {
        if (signingKey.getPublic('hex') !== this.fromAddress) {
            throw new Error('You cannot sign transactions for other wallets!');
        }
        var hashTx = this.calculateHash();
        var sig = signingKey.sign(hashTx, 'base64');
        this.signature = sig.toDER('hex');
    };
    Transaction.prototype.isValid = function () {
        if (this.fromAddress === null)
            return true; // Mining reward
        if (!this.signature || this.signature.length === 0) {
            throw new Error('No signature in this transaction');
        }
        var ec = new elliptic_1.default.ec('secp256k1');
        var publicKey = ec.keyFromPublic(this.fromAddress, 'hex');
        return publicKey.verify(this.calculateHash(), this.signature);
    };
    return Transaction;
}());
exports.Transaction = Transaction;
var Block = /** @class */ (function () {
    function Block(timestamp, transactions, previousHash, difficulty) {
        if (previousHash === void 0) { previousHash = ''; }
        if (difficulty === void 0) { difficulty = 2; }
        this.timestamp = timestamp;
        this.transactions = transactions;
        this.previousHash = previousHash;
        this.difficulty = difficulty;
        this.nonce = 0;
        this.hash = this.calculateHash();
    }
    Block.prototype.calculateHash = function () {
        return crypto_1.default
            .createHash('sha256')
            .update(this.previousHash +
            this.timestamp +
            JSON.stringify(this.transactions) +
            this.nonce +
            this.difficulty)
            .digest('hex');
    };
    Block.prototype.mineBlock = function (difficulty) {
        var target = Array(difficulty + 1).join('0');
        while (this.hash.substring(0, difficulty) !== target) {
            this.nonce++;
            this.hash = this.calculateHash();
        }
        console.log("Block mined: ".concat(this.hash));
    };
    Block.prototype.hasValidTransactions = function () {
        for (var _i = 0, _a = this.transactions; _i < _a.length; _i++) {
            var tx = _a[_i];
            if (!tx.isValid()) {
                return false;
            }
        }
        return true;
    };
    return Block;
}());
exports.Block = Block;
var Blockchain = /** @class */ (function () {
    function Blockchain() {
        this.chain = [this.createGenesisBlock()];
        this.pendingTransactions = [];
        this.miningReward = 100;
        this.difficulty = 2;
        this.nodes = new Set();
    }
    Blockchain.prototype.createGenesisBlock = function () {
        return new Block(Date.now(), [], '0');
    };
    Blockchain.prototype.getLatestBlock = function () {
        return this.chain[this.chain.length - 1];
    };
    Blockchain.prototype.minePendingTransactions = function (miningRewardAddress) {
        var rewardTx = new Transaction(null, miningRewardAddress, this.miningReward);
        this.pendingTransactions.push(rewardTx);
        var block = new Block(Date.now(), this.pendingTransactions, this.getLatestBlock().hash, this.difficulty);
        block.mineBlock(this.difficulty);
        console.log('Block successfully mined!');
        this.chain.push(block);
        this.pendingTransactions = [];
    };
    Blockchain.prototype.addTransaction = function (transaction) {
        if (!transaction.fromAddress || !transaction.toAddress) {
            throw new Error('Transaction must include from and to address');
        }
        if (!transaction.isValid()) {
            throw new Error('Cannot add invalid transaction to chain');
        }
        this.pendingTransactions.push(transaction);
    };
    Blockchain.prototype.getBalanceOfAddress = function (address) {
        var balance = 0;
        for (var _i = 0, _a = this.chain; _i < _a.length; _i++) {
            var block = _a[_i];
            for (var _b = 0, _c = block.transactions; _b < _c.length; _b++) {
                var trans = _c[_b];
                if (trans.fromAddress === address) {
                    balance -= trans.amount;
                }
                if (trans.toAddress === address) {
                    balance += trans.amount;
                }
            }
        }
        return balance;
    };
    Blockchain.prototype.isChainValid = function () {
        for (var i = 1; i < this.chain.length; i++) {
            var currentBlock = this.chain[i];
            var previousBlock = this.chain[i - 1];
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
    };
    Blockchain.prototype.addNode = function (node) {
        try {
            var url = new URL(node);
            this.nodes.add(url.host);
        }
        catch (error) {
            console.log('Invalid URL:', node);
        }
    };
    Blockchain.prototype.replaceChain = function () {
        return __awaiter(this, void 0, void 0, function () {
            var maxLength, newChain, _i, _a, node, response, data, chain, length_1, error_1;
            return __generator(this, function (_b) {
                switch (_b.label) {
                    case 0:
                        maxLength = this.chain.length;
                        newChain = null;
                        _i = 0, _a = this.nodes;
                        _b.label = 1;
                    case 1:
                        if (!(_i < _a.length)) return [3 /*break*/, 8];
                        node = _a[_i];
                        _b.label = 2;
                    case 2:
                        _b.trys.push([2, 6, , 7]);
                        return [4 /*yield*/, fetch("http://".concat(node, "/chain"))];
                    case 3:
                        response = _b.sent();
                        if (!response.ok) return [3 /*break*/, 5];
                        return [4 /*yield*/, response.json()];
                    case 4:
                        data = _b.sent();
                        chain = data.chain;
                        length_1 = data.length;
                        if (length_1 > maxLength && this.isChainValid()) {
                            maxLength = length_1;
                            newChain = chain;
                        }
                        _b.label = 5;
                    case 5: return [3 /*break*/, 7];
                    case 6:
                        error_1 = _b.sent();
                        console.log("Error fetching from node ".concat(node, ":"), error_1);
                        return [3 /*break*/, 7];
                    case 7:
                        _i++;
                        return [3 /*break*/, 1];
                    case 8:
                        if (newChain) {
                            this.chain = newChain;
                            console.log('Chain replaced');
                            return [2 /*return*/, true];
                        }
                        return [2 /*return*/, false];
                }
            });
        });
    };
    return Blockchain;
}());
exports.Blockchain = Blockchain;
// Part 3: Wallets
var Wallet = /** @class */ (function () {
    function Wallet() {
        var ec = new elliptic_1.default.ec('secp256k1');
        var keyPair = ec.genKeyPair();
        this.privateKey = keyPair.getPrivate('hex');
        this.publicKey = keyPair.getPublic('hex');
    }
    Wallet.prototype.getAddress = function () {
        return this.publicKey;
    };
    Wallet.prototype.createTransaction = function (toAddress, amount, blockchain) {
        var balance = blockchain.getBalanceOfAddress(this.publicKey);
        if (balance < amount) {
            throw new Error('Not enough balance');
        }
        var transaction = new Transaction(this.publicKey, toAddress, amount);
        transaction.signTransaction(this.getKeyPair());
        return transaction;
    };
    Wallet.prototype.getKeyPair = function () {
        var ec = new elliptic_1.default.ec('secp256k1');
        return ec.keyFromPrivate(this.privateKey);
    };
    return Wallet;
}());
exports.Wallet = Wallet;
// Part 4: P2P Network
var P2PServer = /** @class */ (function () {
    function P2PServer(blockchain, port) {
        this.blockchain = blockchain;
        this.sockets = [];
        this.app = (0, express_1.default)();
        this.setupExpress(port);
        this.setupWebSocket(port);
    }
    P2PServer.prototype.setupExpress = function (port) {
        var _this = this;
        this.app.use(express_1.default.json());
        this.app.get('/chain', function (req, res) {
            res.json({
                chain: _this.blockchain.chain,
                length: _this.blockchain.chain.length
            });
        });
        this.app.post('/transaction', function (req, res) {
            var transaction = req.body;
            _this.blockchain.addTransaction(transaction);
            _this.broadcastTransaction(transaction);
            res.json({ message: 'Transaction added successfully' });
        });
        this.app.post('/mine', function (req, res) {
            var block = _this.blockchain.minePendingTransactions(req.body.address);
            _this.broadcastMine();
            res.json({ message: 'Block mined successfully', block: block });
        });
        this.app.post('/nodes', function (req, res) {
            var nodes = req.body.nodes;
            nodes.forEach(function (node) {
                _this.blockchain.addNode(node);
            });
            res.json({ message: 'Nodes added successfully' });
        });
        this.app.listen(port, function () {
            console.log("Listening on port ".concat(port));
        });
    };
    P2PServer.prototype.setupWebSocket = function (port) {
        var _this = this;
        this.server = new ws_1.Server({ port: port + 1 });
        this.server.on('connection', function (socket) {
            console.log('New connection');
            _this.sockets.push(socket);
            // @ts-ignore
            socket.on('message', function (message) {
                var data = JSON.parse(message);
                switch (data.type) {
                    case 'CHAIN':
                        _this.handleChainResponse(data.chain);
                        break;
                    case 'TRANSACTION':
                        _this.handleTransaction(data.transaction);
                        break;
                    case 'CLEAR_TRANSACTIONS':
                        _this.handleClearTransactions();
                        break;
                }
            });
        });
    };
    P2PServer.prototype.handleChainResponse = function (chain) {
        if (chain.length > this.blockchain.chain.length && this.blockchain.isChainValid()) {
            this.blockchain.chain = chain;
            this.broadcastChain();
        }
    };
    P2PServer.prototype.handleTransaction = function (transaction) {
        this.blockchain.addTransaction(transaction);
    };
    P2PServer.prototype.handleClearTransactions = function () {
        this.blockchain.pendingTransactions = [];
    };
    P2PServer.prototype.broadcastChain = function () {
        var _this = this;
        this.sockets.forEach(function (socket) {
            socket.send(JSON.stringify({
                type: 'CHAIN',
                chain: _this.blockchain.chain
            }));
        });
    };
    P2PServer.prototype.broadcastTransaction = function (transaction) {
        this.sockets.forEach(function (socket) {
            socket.send(JSON.stringify({
                type: 'TRANSACTION',
                transaction: transaction
            }));
        });
    };
    P2PServer.prototype.broadcastMine = function () {
        var _this = this;
        this.sockets.forEach(function (socket) {
            socket.send(JSON.stringify({
                type: 'CLEAR_TRANSACTIONS'
            }));
            _this.broadcastChain();
        });
    };
    P2PServer.prototype.connectToPeers = function (peers) {
        var _this = this;
        peers.forEach(function (peer) {
            var socket = new WebSocket(peer);
            // @ts-ignore
            socket.on("open", function () {
                _this.sockets.push(socket);
                console.log("Connected to peer:", peer);
            });
            // @ts-ignore
            socket.on("error", function () {
                console.log("Connection failed to peer:", peer);
            });
        });
    };
    return P2PServer;
}());
exports.P2PServer = P2PServer;
// Part 5: CLI Interface
function setupCLI(blockchain, p2pServer) {
    var program = new commander_1.Command();
    program
        .version('1.0.0')
        .description('Simple Blockchain CLI');
    program
        .command('createwallet')
        .description('Create a new wallet')
        .action(function () {
        var wallet = new Wallet();
        console.log('New wallet created:');
        console.log('Public key:', wallet.publicKey);
        console.log('Private key:', wallet.privateKey);
    });
    program
        .command('getbalance <address>')
        .description('Get balance of an address')
        .action(function (address) {
        var balance = blockchain.getBalanceOfAddress(address);
        console.log("Balance of ".concat(address, ": ").concat(balance));
    });
    program
        .command('send <from> <to> <amount>')
        .description('Send amount from one address to another')
        .action(function (from, to, amount) {
        var transaction = new Transaction(from, to, parseInt(amount));
        blockchain.addTransaction(transaction);
        p2pServer.broadcastTransaction(transaction);
        console.log('Transaction added successfully');
    });
    program
        .command('mine <address>')
        .description('Mine pending transactions')
        .action(function (address) {
        blockchain.minePendingTransactions(address);
        p2pServer.broadcastMine();
        console.log('Mining completed');
    });
    program
        .command('printchain')
        .description('Print the entire blockchain')
        .action(function () {
        console.log(JSON.stringify(blockchain.chain, null, 2));
    });
    program
        .command('addnode <node>')
        .description('Add a new node to the network')
        .action(function (node) {
        blockchain.addNode(node);
        console.log("Node ".concat(node, " added successfully"));
    });
    program.parse(process.argv);
}
// Main execution
if (require.main === module) {
    var blockchain = new Blockchain();
    var p2pServer = new P2PServer(blockchain, 3001);
    // Connect to peers if provided
    if (process.argv.length > 2 && process.argv[2] === 'connect') {
        var peers = process.argv.slice(3);
        p2pServer.connectToPeers(peers);
    }
    setupCLI(blockchain, p2pServer);
}
