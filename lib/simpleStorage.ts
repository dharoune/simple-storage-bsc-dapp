export const SIMPLE_STORAGE_ABI = [
  "function getMessage() view returns (string)",
  "function setMessage(string newMessage)",
  "event MessageChanged(string newMessage)",
] as const;

const address = process.env.NEXT_PUBLIC_SIMPLE_STORAGE_ADDRESS;

if (!address) {
  throw new Error(
    "NEXT_PUBLIC_SIMPLE_STORAGE_ADDRESS is missing"
  );
}

export const SIMPLE_STORAGE_ADDRESS: string = address;