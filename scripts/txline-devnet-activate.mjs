import { existsSync, readFileSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  createAssociatedTokenAccountInstruction,
  getAssociatedTokenAddressSync,
} from '@solana/spl-token';
import {
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
  Transaction,
  sendAndConfirmTransaction,
} from '@solana/web3.js';
import nacl from 'tweetnacl';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');

function loadEnvIntoProcess(filePath) {
  if (!existsSync(filePath)) return;

  const content = readFileSync(filePath, 'utf8');
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    const equalsIndex = trimmed.indexOf('=');
    if (equalsIndex === -1) continue;

    const key = trimmed.slice(0, equalsIndex).trim();
    let value = trimmed.slice(equalsIndex + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }

    if (!process.env[key]) {
      process.env[key] = value;
    }
  }
}

loadEnvIntoProcess(path.resolve(projectRoot, '.env.local'));
loadEnvIntoProcess(path.resolve(projectRoot, '.env.devnet.local'));

const DEVNET_CONFIG = {
  rpcUrl: 'https://api.devnet.solana.com',
  apiOrigin: 'https://txline-dev.txodds.com',
  apiBaseUrl: 'https://txline-dev.txodds.com/api',
  programId: new PublicKey('6pW64gN1s2uqjHkn1unFeEjAwJkPGHoppGvS715wyP2J'),
  txlTokenMint: new PublicKey('4Zao8ocPhmMgq7PdsYWyxvqySMGx7xb9cMftPMkEokRG'),
  usdtMint: new PublicKey('ELWTKspHKCnCfCiCiqYw1EDH77k8VCP74dK9qytG2Ujh'),
  serviceLevelId: Number.parseInt(process.env.TXLINE_DEVNET_SERVICE_LEVEL || '1', 10),
  weeks: Number.parseInt(process.env.TXLINE_DEVNET_WEEKS || '4', 10),
  leagues: (process.env.TXLINE_DEVNET_LEAGUES || '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean)
    .map((value) => Number.parseInt(value, 10)),
  walletPath: path.resolve(
    projectRoot,
    process.env.TXLINE_DEVNET_KEYPAIR_PATH || 'txline-activation-wallet.json'
  ),
  envPath: path.resolve(projectRoot, process.env.TXLINE_DEVNET_ENV_PATH || '.env.devnet.local'),
};

const subscribeDiscriminator = Buffer.from([254, 28, 191, 138, 156, 179, 183, 53]);
const requestDevnetFaucetDiscriminator = Buffer.from([49, 178, 104, 8, 23, 120, 186, 21]);

function parseEnv(content) {
  return content.split(/\r?\n/).reduce((entries, line) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      return entries;
    }

    const equalsIndex = trimmed.indexOf('=');
    if (equalsIndex === -1) {
      return entries;
    }

    const key = trimmed.slice(0, equalsIndex).trim();
    let value = trimmed.slice(equalsIndex + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }

    entries[key] = value;
    return entries;
  }, {});
}

function serializeEnv(entries) {
  return Object.entries(entries)
    .map(([key, value]) => `${key}=${value}`)
    .join('\n')
    .concat('\n');
}

async function loadEnvFile(filePath) {
  if (!existsSync(filePath)) {
    return {};
  }

  return parseEnv(await readFile(filePath, 'utf8'));
}

async function saveEnvFile(filePath, entries) {
  await writeFile(filePath, serializeEnv(entries), 'utf8');
}

async function ensureKeypair(filePath) {
  if (existsSync(filePath)) {
    const secret = JSON.parse(await readFile(filePath, 'utf8'));
    return Keypair.fromSecretKey(Uint8Array.from(secret));
  }

  const keypair = Keypair.generate();
  await writeFile(filePath, JSON.stringify(Array.from(keypair.secretKey), null, 2), 'utf8');
  return keypair;
}

function encodeSubscribeData(serviceLevelId, weeks) {
  const args = Buffer.alloc(3);
  args.writeUInt16LE(serviceLevelId, 0);
  args.writeUInt8(weeks, 2);
  return Buffer.concat([subscribeDiscriminator, args]);
}

function encodeRequestDevnetFaucetData() {
  return requestDevnetFaucetDiscriminator;
}

async function fetchGuestJwt(apiOrigin) {
  const response = await fetch(`${apiOrigin}/auth/guest/start`, { method: 'POST' });

  if (!response.ok) {
    throw new Error(`Guest session failed with ${response.status}`);
  }

  const payload = await response.json();
  if (!payload?.token) {
    throw new Error('Guest session did not return a token');
  }

  return payload.token;
}

async function ensureSolBalance(connection, wallet) {
  const balance = await connection.getBalance(wallet.publicKey, 'confirmed');
  if (balance >= 100000000) {
    return;
  }

  if (process.env.TXLINE_DEVNET_AUTO_AIRDROP !== 'true') {
    throw new Error(
      `Fund ${wallet.publicKey.toBase58()} with devnet SOL before activation. Current balance is ${balance / 1000000000} SOL; need at least 0.1 SOL.`
    );
  }

  const signature = await connection.requestAirdrop(wallet.publicKey, 1000000000);
  const latestBlockhash = await connection.getLatestBlockhash('confirmed');
  await connection.confirmTransaction({
    signature,
    blockhash: latestBlockhash.blockhash,
    lastValidBlockHeight: latestBlockhash.lastValidBlockHeight,
  }, 'confirmed');
}

async function getOrCreateAta(connection, payer, mint, owner, tokenProgramId) {
  const ata = getAssociatedTokenAddressSync(
    mint,
    owner,
    false,
    tokenProgramId,
    ASSOCIATED_TOKEN_PROGRAM_ID
  );

  const accountInfo = await connection.getAccountInfo(ata, 'confirmed');
  if (accountInfo) {
    return ata;
  }

  const transaction = new Transaction().add(
    createAssociatedTokenAccountInstruction(
      payer.publicKey,
      ata,
      owner,
      mint,
      tokenProgramId,
      ASSOCIATED_TOKEN_PROGRAM_ID
    )
  );

  await sendAndConfirmTransaction(connection, transaction, [payer], { commitment: 'confirmed' });
  return ata;
}

async function sendRawInstruction(connection, payer, instruction) {
  const transaction = new Transaction().add(instruction);
  await ensureSolBalance(connection, payer);
  return sendAndConfirmTransaction(connection, transaction, [payer], { commitment: 'confirmed' });
}

function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function extractApiToken(payload) {
  if (!payload) return '';
  if (typeof payload === 'string') return payload;
  if (typeof payload.token === 'string') return payload.token;
  if (typeof payload.apiToken === 'string') return payload.apiToken;
  if (typeof payload.accessToken === 'string') return payload.accessToken;
  if (typeof payload.data === 'string') return payload.data;
  if (payload.data && typeof payload.data === 'object') return extractApiToken(payload.data);
  return '';
}

function summarizeActivationPayload(payload) {
  if (typeof payload === 'string') return payload;
  if (!payload || typeof payload !== 'object') return String(payload);

  return JSON.stringify(
    Object.fromEntries(Object.entries(payload).map(([key, value]) => [
      key,
      /token|jwt|secret|signature/i.test(key) && typeof value === 'string'
        ? `${value.slice(0, 8)}...${value.slice(-6)}`
        : value
    ]))
  );
}

async function main() {
  const connection = new Connection(DEVNET_CONFIG.rpcUrl, 'confirmed');
  const wallet = await ensureKeypair(DEVNET_CONFIG.walletPath);
  await ensureSolBalance(connection, wallet);

  const userTokenAccount = await getOrCreateAta(connection, wallet, DEVNET_CONFIG.txlTokenMint, wallet.publicKey, TOKEN_2022_PROGRAM_ID);
  const userUsdtAta = await getOrCreateAta(connection, wallet, DEVNET_CONFIG.usdtMint, wallet.publicKey, TOKEN_PROGRAM_ID);

  const [tokenTreasuryPda] = PublicKey.findProgramAddressSync(
    [Buffer.from('token_treasury_v2')],
    DEVNET_CONFIG.programId
  );
  const tokenTreasuryVault = getAssociatedTokenAddressSync(
    DEVNET_CONFIG.txlTokenMint,
    tokenTreasuryPda,
    true,
    TOKEN_2022_PROGRAM_ID,
    ASSOCIATED_TOKEN_PROGRAM_ID
  );

  const [pricingMatrixPda] = PublicKey.findProgramAddressSync(
    [Buffer.from('pricing_matrix')],
    DEVNET_CONFIG.programId
  );
  const [usdtTreasuryPda] = PublicKey.findProgramAddressSync(
    [Buffer.from('usdt_treasury')],
    DEVNET_CONFIG.programId
  );
  const [faucetTrackerPda] = PublicKey.findProgramAddressSync(
    [Buffer.from('faucet_tracker')],
    DEVNET_CONFIG.programId
  );

  if (process.env.TXLINE_DEVNET_USE_FAUCET === 'true') {
    const faucetInstruction = {
      keys: [
        { pubkey: wallet.publicKey, isSigner: true, isWritable: true },
        { pubkey: faucetTrackerPda, isSigner: false, isWritable: true },
        { pubkey: DEVNET_CONFIG.usdtMint, isSigner: false, isWritable: true },
        { pubkey: userUsdtAta, isSigner: false, isWritable: true },
        { pubkey: usdtTreasuryPda, isSigner: false, isWritable: false },
        { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
        { pubkey: ASSOCIATED_TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
        { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
      ],
      programId: DEVNET_CONFIG.programId,
      data: encodeRequestDevnetFaucetData(),
    };

    const faucetSignature = await sendRawInstruction(connection, wallet, faucetInstruction);
    console.log(`Devnet faucet requested: ${faucetSignature}`);
  }

  const subscribeData = encodeSubscribeData(DEVNET_CONFIG.serviceLevelId, DEVNET_CONFIG.weeks);
  const subscribeInstruction = {
    keys: [
      { pubkey: wallet.publicKey, isSigner: true, isWritable: true },
      { pubkey: pricingMatrixPda, isSigner: false, isWritable: false },
      { pubkey: DEVNET_CONFIG.txlTokenMint, isSigner: false, isWritable: false },
      { pubkey: userTokenAccount, isSigner: false, isWritable: true },
      { pubkey: tokenTreasuryVault, isSigner: false, isWritable: true },
      { pubkey: tokenTreasuryPda, isSigner: false, isWritable: false },
      { pubkey: TOKEN_2022_PROGRAM_ID, isSigner: false, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
      { pubkey: ASSOCIATED_TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
    ],
    programId: DEVNET_CONFIG.programId,
    data: subscribeData,
  };

  const txSig = await sendRawInstruction(connection, wallet, subscribeInstruction);
  console.log(`Devnet subscription confirmed: ${txSig}`);

  const guestJwt = await fetchGuestJwt(DEVNET_CONFIG.apiOrigin);
  const messageString = `${txSig}:${DEVNET_CONFIG.leagues.join(',')}:${guestJwt}`;
  const walletSignature = Buffer.from(
    nacl.sign.detached(new TextEncoder().encode(messageString), wallet.secretKey)
  ).toString('base64');

  let activationPayload = null;
  let activationResponse = null;
  for (let attempt = 1; attempt <= 8; attempt += 1) {
    activationResponse = await fetch(`${DEVNET_CONFIG.apiBaseUrl}/token/activate`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: `Bearer ${guestJwt}`,
      },
      body: JSON.stringify({
        txSig,
        walletSignature,
        leagues: DEVNET_CONFIG.leagues,
      }),
    });

    const activationText = await activationResponse.text();
    try {
      activationPayload = JSON.parse(activationText);
    } catch {
      activationPayload = activationText;
    }

    const summary = summarizeActivationPayload(activationPayload);
    if (activationResponse.ok) {
      break;
    }

    if (activationResponse.status === 403 && /processing/i.test(summary) && attempt < 8) {
      console.log(`Activation is still processing. Retrying in 10s (${attempt}/8)...`);
      await sleep(10000);
      continue;
    }

    throw new Error(`Token activation failed with ${activationResponse.status}: ${summary}`);
  }

  const apiToken = extractApiToken(activationPayload);
  if (!apiToken) {
    throw new Error(`Token activation did not return a usable token: ${summarizeActivationPayload(activationPayload)}`);
  }

  const envEntries = await loadEnvFile(DEVNET_CONFIG.envPath);
  envEntries.TXLINE_NETWORK = 'devnet';
  envEntries.TXLINE_API_ORIGIN = DEVNET_CONFIG.apiOrigin;
  envEntries.TXLINE_API_BASE_URL = DEVNET_CONFIG.apiBaseUrl;
  envEntries.TXLINE_GUEST_JWT = guestJwt;
  envEntries.TXLINE_API_TOKEN = apiToken;
  envEntries.TXLINE_DEMO_MODE = 'false';
  envEntries.TXLINE_DEVNET_KEYPAIR_PATH = path.relative(projectRoot, DEVNET_CONFIG.walletPath).replaceAll('\\', '/');

  await saveEnvFile(DEVNET_CONFIG.envPath, envEntries);

  console.log('Devnet API token activated successfully.');
  console.log(`Wallet: ${wallet.publicKey.toBase58()}`);
  console.log(`Guest JWT saved to: ${path.basename(DEVNET_CONFIG.envPath)}`);
  console.log(`API token saved to: ${path.basename(DEVNET_CONFIG.envPath)}`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
