import { initWallet, getWallet } from '0xsequence';
import type { SequenceProvider } from '0xsequence';

let _wallet: SequenceProvider | null = null;

/**
 * Returns the Sequence wallet provider, initializing it once.
 * Never touches window.ethereum or any injected wallet.
 */
export function getSequenceWallet(): SequenceProvider {
  if (_wallet) return _wallet;

  const accessKey = import.meta.env.VITE_SEQUENCE_PROJECT_ACCESS_KEY as string | undefined;
  if (!accessKey) {
    throw new Error(
      'VITE_SEQUENCE_PROJECT_ACCESS_KEY is not set. ' +
        'Add it to your environment variables from sequence.build.'
    );
  }

  _wallet = initWallet(accessKey, {
    defaultNetwork: 137, // Polygon
    defaultEIP6492: true,
  });

  return _wallet;
}

/**
 * Connect to Sequence and sign a message.
 * Opens the Sequence web-wallet popup — never prompts MetaMask/Rabby/Ronin.
 *
 * @returns { address, signature }
 */
export async function sequenceSign(
  message: string
): Promise<{ address: string; signature: string }> {
  const wallet = getSequenceWallet();

  // Connect — this opens sequence.app, NOT any injected wallet
  const connectResult = await wallet.connect({
    app: 'Olderfall Exchange',
  });

  if (!connectResult.connected) {
    throw new Error('Sequence connection was cancelled or rejected.');
  }

  const signer = wallet.getSigner();
  const address = await signer.getAddress();
  const signature = await signer.signMessage(message);

  return { address, signature };
}
