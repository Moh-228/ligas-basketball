import * as Network from 'expo-network';

const offline = () => new Error('Network request failed');

/** Runs a request, giving up quickly when there is no usable network. */
export async function request<T>(run: () => Promise<T>): Promise<T> {
  const network = await Network.getNetworkStateAsync().catch(() => null);
  if (network?.isConnected === false) throw offline();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      run(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(offline()), 8000);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}
