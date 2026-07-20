export const SIMPLE_STORAGE_ABI = [
  "function getMessage() view returns (string)",
  "function setMessage(string newMessage)",
  "event MessageChanged(string newMessage)",
] as const;

export const SIMPLE_STORAGE_ADDRESS =
  process.env.NEXT_PUBLIC_SIMPLE_STORAGE_ADDRESS;

if (!SIMPLE_STORAGE_ADDRESS) {
  throw new Error(
    "NEXT_PUBLIC_SIMPLE_STORAGE_ADDRESS is missing"
  );
}
