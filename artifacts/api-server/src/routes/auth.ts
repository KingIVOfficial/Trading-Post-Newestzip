import { Router, type Request, type Response } from "express";
import { ethers } from "ethers";
import jwt from "jsonwebtoken";
import { randomBytes } from "crypto";
import { RequestAuthChallengeBody, VerifyAuthSignatureBody } from "@workspace/api-zod";

const router = Router();

// ─── In-memory nonce store (keyed by lowercase wallet) ───────────────────────
const NONCE_TTL_MS = 5 * 60 * 1000;
const nonceStore = new Map<string, { nonce: string; expiresAt: number }>();

function getJwtSecret(): string {
  return process.env.SESSION_SECRET ?? "olderfall-dev-secret-change-in-prod";
}

// ─── EIP-1271 / EIP-6492 signature verification ──────────────────────────────
//
// Sequence wallets are smart-contract wallets. Their signatures are NOT
// recoverable via standard ecrecover. We verify them using:
//   1. EIP-6492 universal validator (handles counterfactual/undeployed wallets)
//   2. EIP-1271 isValidSignature (handles deployed wallets)
//   3. Standard ecrecover fallback (for EOA wallets)
//
// EIP-6492 magic suffix — last 32 bytes of the sig equal this value when the
// wallet hasn't been deployed yet.
const EIP6492_MAGIC_SUFFIX =
  "6492649264926492649264926492649264926492649264926492649264926492";

// Stateless EIP-6492 universal validator deployed on all EVM chains.
const UNIVERSAL_VALIDATOR_ADDRESS = "0x77700005BEA4DE0A78b956517f099260C2CA9a26";
const UNIVERSAL_VALIDATOR_ABI = [
  "function isValidSig(address _signer, bytes32 _hash, bytes calldata _signature) external returns (bool)",
];

const EIP1271_ABI = [
  "function isValidSignature(bytes32 _hash, bytes memory _signature) external view returns (bytes4)",
];
const EIP1271_MAGIC = "0x1626ba7e";

// Use Polygon as the primary verification chain (where Sequence wallets live).
const POLYGON_RPC = "https://polygon-rpc.com";

async function verifySignature(
  walletAddress: string,
  message: string,
  signature: string
): Promise<boolean> {
  const msgHash = ethers.hashMessage(message); // keccak256 of the personal_sign prefix + message
  const sigHex = signature.startsWith("0x") ? signature.slice(2) : signature;

  // ── 1. EIP-6492 (counterfactual wallet, signature includes factory deploy data)
  if (sigHex.toLowerCase().endsWith(EIP6492_MAGIC_SUFFIX)) {
    const provider = new ethers.JsonRpcProvider(POLYGON_RPC);
    try {
      const iface = new ethers.Interface(UNIVERSAL_VALIDATOR_ABI);
      const calldata = iface.encodeFunctionData("isValidSig", [
        walletAddress,
        msgHash,
        signature,
      ]);
      const result = await provider.call({ to: UNIVERSAL_VALIDATOR_ADDRESS, data: calldata });
      // Returns bool encoded as uint256: 0x0000...0001 = true
      return result !== "0x" && BigInt(result) !== 0n;
    } catch {
      return false;
    }
  }

  // ── 2. EIP-1271 (deployed smart-contract wallet, e.g. Sequence on Polygon)
  try {
    const provider = new ethers.JsonRpcProvider(POLYGON_RPC);
    const contract = new ethers.Contract(walletAddress, EIP1271_ABI, provider);
    const result: string = await contract.isValidSignature(msgHash, signature);
    if (result.toLowerCase() === EIP1271_MAGIC) return true;
  } catch {
    // Wallet not deployed on Polygon or call failed — try next
  }

  // ── 3. Standard ecrecover fallback (plain EOA signature)
  try {
    const recovered = ethers.verifyMessage(message, signature);
    return recovered.toLowerCase() === walletAddress.toLowerCase();
  } catch {
    return false;
  }
}

// ─── POST /auth/challenge ─────────────────────────────────────────────────────
// Returns { nonce, message, token, wallet }.
// The JWT is issued here — the frontend does not sign anything.

router.post("/challenge", (req: Request, res: Response) => {
  const parsed = RequestAuthChallengeBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const wallet = parsed.data.wallet.toLowerCase();
  const nonce = randomBytes(16).toString("hex");
  const expiresAt = Date.now() + NONCE_TTL_MS;

  nonceStore.set(wallet, { nonce, expiresAt });

  const message =
    `Welcome to Olderfall Exchange!\n\n` +
    `Sign this message to verify you own this wallet.\n\n` +
    `Nonce: ${nonce}\n` +
    `Wallet: ${wallet}`;

  // Issue the session token directly — no client-side signing required.
  const token = jwt.sign({ wallet }, getJwtSecret(), { expiresIn: "7d" });

  res.json({ nonce, message, token, wallet });
});

// ─── POST /auth/verify ────────────────────────────────────────────────────────

router.post("/verify", async (req: Request, res: Response) => {
  const parsed = VerifyAuthSignatureBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const { wallet, signature } = parsed.data;
  const walletLc = wallet.toLowerCase();
  const entry = nonceStore.get(walletLc);

  if (!entry || Date.now() > entry.expiresAt) {
    res.status(401).json({ error: "Challenge expired or not found. Request a new challenge." });
    return;
  }

  const message =
    `Welcome to Olderfall Exchange!\n\n` +
    `Sign this message to verify you own this wallet.\n\n` +
    `Nonce: ${entry.nonce}\n` +
    `Wallet: ${walletLc}`;

  const valid = await verifySignature(walletLc, message, signature);
  if (!valid) {
    res.status(401).json({ error: "Signature verification failed. Ensure you are signing with the correct Sequence wallet." });
    return;
  }

  // Consume nonce (one-time use)
  nonceStore.delete(walletLc);

  const token = jwt.sign({ wallet: walletLc }, getJwtSecret(), { expiresIn: "7d" });
  res.json({ token, wallet: walletLc });
});

export default router;
