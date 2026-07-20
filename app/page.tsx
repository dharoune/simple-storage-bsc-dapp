"use client";

import {
  BrowserProvider,
  Contract,
  formatEther,
  type EventLog,
  type Signer,
} from "ethers";
import { useEffect, useState } from "react";
import {
  SIMPLE_STORAGE_ABI,
  SIMPLE_STORAGE_ADDRESS,
} from "../lib/simpleStorage";

declare global {
  interface Window {
    ethereum?: {
      request: (args: {
        method: string;
        params?: unknown[];
      }) => Promise<unknown>;

      on?: (
        eventName: string,
        listener: (...args: unknown[]) => void
      ) => void;

      removeListener?: (
        eventName: string,
        listener: (...args: unknown[]) => void
      ) => void;
    };
  }
}

type MessageHistoryItem = {
  message: string;
  blockNumber: number;
  transactionHash: string;
};

const CONTRACT_ADDRESS: string = SIMPLE_STORAGE_ADDRESS;
const BSC_TESTNET_CHAIN_ID = 97;
const BSC_TESTNET_CHAIN_ID_HEX = "0x61";
const BSC_TESTNET_EXPLORER = "https://testnet.bscscan.com";
const BSC_TESTNET_PARAMS = {
  chainId: BSC_TESTNET_CHAIN_ID_HEX,
  chainName: "BNB Smart Chain Testnet",
  nativeCurrency: {
    name: "Test BNB",
    symbol: "tBNB",
    decimals: 18,
  },
  rpcUrls: ["https://data-seed-prebsc-1-s1.bnbchain.org:8545"],
  blockExplorerUrls: ["https://testnet.bscscan.com"],
};

export default function Home() {
  // State declarations
  const [walletAddress, setWalletAddress] = useState("");
  const [status, setStatus] = useState("Wallet not connected");
  const [message, setMessage] = useState(
    "Connect your wallet to load the stored message."
  );
  const [newMessage, setNewMessage] = useState("");
  const [balance, setBalance] = useState("");
  const [networkName, setNetworkName] = useState("Not detected");
  const [isCorrectNetwork, setIsCorrectNetwork] = useState(false);
  const [transactionHash, setTransactionHash] = useState("");
  const [lastUpdated, setLastUpdated] = useState(
    "Not updated during this session"
  );
  const [messageHistory, setMessageHistory] = useState<MessageHistoryItem[]>([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const [isConnecting, setIsConnecting] = useState(false);
  const [isLoadingMessage, setIsLoadingMessage] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);

  // First useEffect: account/network detection
  function shortenAddress(address: string) {
    return `${address.slice(0, 6)}...${address.slice(-4)}`;
  }

  useEffect(() => {
    const ethereumProvider = window.ethereum;

    if (!ethereumProvider) {
      setStatus("MetaMask is not installed.");
      return;
    }

    async function refreshWalletState() {
      const activeEthereum = window.ethereum;

      if (!activeEthereum) {
        setStatus("MetaMask is not installed.");
        return;
      }

      try {
        const accounts = (await activeEthereum.request({
          method: "eth_accounts",
        })) as string[];

        if (!accounts.length) {
          setWalletAddress("");
          setBalance("");
          setNetworkName("Not detected");
          setIsCorrectNetwork(false);
          setMessage("Connect your wallet to load the stored message.");
          setStatus("Wallet not connected");
          return;
        }

        const provider = new BrowserProvider(activeEthereum);
        const network = await provider.getNetwork();
        const address = accounts[0];
        const walletBalance = await provider.getBalance(address);

        const onBscTestnet =
          Number(network.chainId) === BSC_TESTNET_CHAIN_ID;

        setWalletAddress(address);
        setBalance(Number(formatEther(walletBalance)).toFixed(4));
        setIsCorrectNetwork(onBscTestnet);

        if (!onBscTestnet) {
          setNetworkName(
            `Wrong network — chain ID ${network.chainId.toString()}`
          );
          setStatus(
            "Please switch MetaMask to BNB Smart Chain Testnet."
          );
          setMessage(
            "The contract is unavailable on the selected network."
          );
          return;
        }

        setNetworkName("BNB Smart Chain Testnet");

        const contract = new Contract(
          CONTRACT_ADDRESS,
          SIMPLE_STORAGE_ABI,
          provider
        );

        const storedMessage = await contract.getMessage();

        setMessage(storedMessage || "No message stored yet.");
        setStatus("Wallet connected successfully");
      } catch (error) {
        console.error("Wallet refresh error:", error);
        setStatus("Unable to refresh wallet information.");
      }
    }

    function handleAccountsChanged() {
      void refreshWalletState();
    }

    function handleChainChanged() {
      void refreshWalletState();
    }

    void refreshWalletState();

    ethereumProvider.on?.(
      "accountsChanged",
      handleAccountsChanged
    );

    ethereumProvider.on?.(
      "chainChanged",
      handleChainChanged
    );

    return () => {
      ethereumProvider.removeListener?.(
        "accountsChanged",
        handleAccountsChanged
      );

      ethereumProvider.removeListener?.(
        "chainChanged",
        handleChainChanged
      );
    };
  }, []);

  // Second useEffect: contract-event listener
  useEffect(() => {
    if (!window.ethereum || !walletAddress || !isCorrectNetwork) {
      return;
    }

    let contract: Contract | undefined;

    function handleMessageChanged(newValue: string) {
      setMessage(newValue);
      setLastUpdated(new Date().toLocaleTimeString());
      setStatus("A new message was received from BNB Testnet.");
    }

    async function startListening() {
      try {
        const provider = new BrowserProvider(window.ethereum!);

        contract = new Contract(
          CONTRACT_ADDRESS,
          SIMPLE_STORAGE_ABI,
          provider
        );

        await contract.on("MessageChanged", handleMessageChanged);
      } catch (error) {
        console.error("Event-listener error:", error);
      }
    }

    void startListening();

    return () => {
      if (contract) {
        void contract.off("MessageChanged", handleMessageChanged);
      }
    };
  }, [walletAddress, isCorrectNetwork]);

  async function loadMessageHistory(provider: BrowserProvider) {
    try {
      setIsLoadingHistory(true);
      setHistoryError("");

      const latestBlock = await provider.getBlockNumber();

      const firstBlock = Math.max(latestBlock - 20_000, 0);
      const chunkSize = 1_000;

      const contract = new Contract(
        CONTRACT_ADDRESS,
        SIMPLE_STORAGE_ABI,
        provider
      );

      const filter = contract.filters.MessageChanged();
      const allLogs: EventLog[] = [];

      for (
        let startBlock = firstBlock;
        startBlock <= latestBlock;
        startBlock += chunkSize
      ) {
        const endBlock = Math.min(startBlock + chunkSize - 1, latestBlock);

        const logs = await contract.queryFilter(filter, startBlock, endBlock);

        for (const log of logs) {
          if ("args" in log) {
            allLogs.push(log as EventLog);
          }
        }
      }

      const history = allLogs
        .map((log) => ({
          message: String(log.args[0]),
          blockNumber: log.blockNumber,
          transactionHash: log.transactionHash,
        }))
        .reverse()
        .slice(0, 10);

      setMessageHistory(history);
    } catch (error) {
      console.error("Message-history error:", error);

      setHistoryError(
        error instanceof Error
          ? error.message
          : "Unable to load recent contract events."
      );
    } finally {
      setIsLoadingHistory(false);
    }
  }

  async function loadWalletInformation(provider: BrowserProvider, address: string) {
    const network = await provider.getNetwork();
    const walletBalance = await provider.getBalance(address);

    const onBscTestnet = Number(network.chainId) === BSC_TESTNET_CHAIN_ID

    setIsCorrectNetwork(onBscTestnet);
    setNetworkName(
      onBscTestnet
        ? "BNB Smart Chain Testnet"
        : `Wrong network — chain ID ${network.chainId.toString()}`
    );

    setBalance(Number(formatEther(walletBalance)).toFixed(4));
  }

  async function switchToBscTestnet() {
    try {
      const activeEthereum = window.ethereum;

      if (!activeEthereum) {
        setStatus("MetaMask is not installed.");
        return;
      }

      setStatus("Requesting network switch...");

      await activeEthereum.request({
        method: "wallet_switchEthereumChain",
        params: [{ chainId: BSC_TESTNET_CHAIN_ID_HEX }],
      });

      const provider = new BrowserProvider(activeEthereum);
      await loadMessageHistory(provider);
      setStatus("Switched to BNB Smart Chain Testnet.");
    } catch (error: unknown) {
      const providerError = error as {
        code?: number;
        message?: string;
      };

      if (providerError.code === 4902) {
        try {
          const activeEthereum = window.ethereum;

          if (!activeEthereum) {
            setStatus("MetaMask is not installed.");
            return;
          }

          await activeEthereum.request({
            method: "wallet_addEthereumChain",
            params: [BSC_TESTNET_PARAMS],
          });

          setStatus("BNB Smart Chain Testnet added successfully.");
        } catch (addError) {
          console.error("Add-network error:", addError);
          setStatus("Unable to add BNB Smart Chain Testnet.");
        }

        return;
      }

      if (providerError.code === 4001) {
        setStatus("Network-switch request was rejected.");
        return;
      }

      console.error("Network-switch error:", error);
      setStatus(providerError.message ?? "Unable to switch networks.");
    }
  }

  async function loadStoredMessage(signer?: Signer) {
    try {
      setIsLoadingMessage(true);
      setStatus("Loading current message...");

      if (!window.ethereum) {
        throw new Error("MetaMask is not installed.");
      }

      const provider = new BrowserProvider(window.ethereum);
      const contract = new Contract(
        CONTRACT_ADDRESS,
        SIMPLE_STORAGE_ABI,
        signer ?? provider
      );

      const storedMessage = await contract.getMessage();
      setMessage(storedMessage || "No message stored yet.");
      setStatus("Message loaded successfully");
    } catch (error) {
      console.error(error);
      setMessage("Unable to load the current message.");
      setStatus("Unable to load the message from the contract.");
    } finally {
      setIsLoadingMessage(false);
    }
  }

  async function connectWallet() {
    try {
      setIsConnecting(true);
      setStatus("Connecting to MetaMask...");

      if (!window.ethereum) {
        throw new Error("MetaMask is not installed.");
      }

      const accounts = (await window.ethereum.request({
        method: "eth_requestAccounts",
      })) as string[];

      if (!accounts?.length) {
        throw new Error("No account was selected.");
      }

      const provider = new BrowserProvider(window.ethereum);
      const signer = await provider.getSigner();
      const address = await signer.getAddress();
      const network = await provider.getNetwork();

      setTransactionHash("");

      if (Number(network.chainId) !== BSC_TESTNET_CHAIN_ID) {
        setStatus("Please switch MetaMask to BNB Smart Chain Testnet.");
        return;
      }

      setWalletAddress(address);
      setStatus("Wallet connected successfully");
      await loadWalletInformation(provider, address);
      await loadStoredMessage(signer);
      await loadMessageHistory(provider);
    } catch (error) {
      console.error(error);
      setStatus("Wallet connection was rejected or failed.");
    } finally {
      setIsConnecting(false);
    }
  }

  async function updateMessage() {
    if (!newMessage.trim()) {
      setStatus("Enter a new message before updating.");
      return;
    }

    if (!walletAddress) {
      setStatus("Connect your wallet before updating the message.");
      return;
    }

    try {
      setIsUpdating(true);
      setStatus("Sending update transaction...");

      if (!window.ethereum) {
        throw new Error("MetaMask is not installed.");
      }

      const provider = new BrowserProvider(window.ethereum);
      const signer = await provider.getSigner();
      const contract = new Contract(CONTRACT_ADDRESS, SIMPLE_STORAGE_ABI, signer);

      setStatus("Please confirm the transaction in MetaMask...");

      const tx = await contract.setMessage(newMessage.trim());

      setTransactionHash(tx.hash);
      setStatus("Transaction sent. Waiting for blockchain confirmation...");

      const receipt = await tx.wait();

      if (!receipt) {
        throw new Error("The transaction receipt was not returned.");
      }

      const updatedMessage = await contract.getMessage();
      setMessage(updatedMessage || "No message stored yet.");
      setLastUpdated(new Date().toLocaleString());
      setNewMessage("");
      setStatus("Message updated successfully");

      setMessageHistory((previousHistory) => {
        const newHistoryItem: MessageHistoryItem = {
          message: String(updatedMessage),
          blockNumber: receipt.blockNumber,
          transactionHash: tx.hash,
        };

        return [
          newHistoryItem,
          ...previousHistory.filter(
            (item) => item.transactionHash !== tx.hash
          ),
        ].slice(0, 10);
      });
    } catch (error) {
      console.error(error);
      setStatus("Failed to update the message on-chain.");
    } finally {
      setIsUpdating(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-950 px-6 text-white">
      <section className="w-full max-w-xl rounded-2xl border border-slate-800 bg-slate-900 p-8 shadow-xl">
        <p className="mb-2 text-sm font-semibold uppercase tracking-widest text-yellow-400">
          BNB Smart Chain Testnet
        </p>

        <h1 className="text-4xl font-bold">Simple Storage DApp</h1>

        <p className="mt-4 text-slate-300">
          Connect MetaMask, read the message stored in your smart contract, and
          update it on-chain.
        </p>

        <button
          type="button"
          onClick={connectWallet}
          disabled={isConnecting}
          className="mt-8 w-full rounded-xl bg-yellow-400 px-5 py-3 font-semibold text-black transition hover:bg-yellow-300 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isConnecting
            ? "Connecting..."
            : walletAddress
              ? shortenAddress(walletAddress)
              : "Connect MetaMask"}
        </button>

        {walletAddress && !isCorrectNetwork && (
          <button
            type="button"
            onClick={switchToBscTestnet}
            className="mt-4 w-full rounded-xl border border-red-400 px-5 py-3 font-semibold text-red-400 transition hover:bg-red-400 hover:text-black"
          >
            Switch to BNB Smart Chain Testnet
          </button>
        )}

        <div className="mt-6 rounded-xl bg-slate-950 p-5">
          <div className="flex items-center justify-between">
            <p className="text-sm text-slate-400">Wallet status</p>

            <span
              className={`rounded-full px-3 py-1 text-xs font-semibold ${
                walletAddress && isCorrectNetwork
                  ? "bg-green-500/15 text-green-400"
                  : "bg-red-500/15 text-red-400"
              }`}
            >
              {walletAddress && isCorrectNetwork ? "Connected" : "Attention needed"}
            </span>
          </div>

          <p className="mt-3 text-lg">{status}</p>

          {walletAddress && (
            <div className="mt-5 space-y-4 text-sm">
              <div>
                <p className="text-slate-500">Wallet</p>
                <p className="mt-1 break-all text-slate-300">{walletAddress}</p>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p className="text-slate-500">Network</p>
                  <p
                    className={`mt-1 ${
                      isCorrectNetwork ? "text-green-400" : "text-red-400"
                    }`}
                  >
                    {networkName}
                  </p>
                </div>

                <div>
                  <p className="text-slate-500">Balance</p>
                  <p className="mt-1 text-slate-300">
                    {balance ? `${balance} tBNB` : "Loading..."}
                  </p>
                </div>
              </div>

              <div>
                <p className="text-slate-500">Contract</p>
                <a
                  href={`${BSC_TESTNET_EXPLORER}/address/${CONTRACT_ADDRESS}`}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-1 block break-all text-yellow-400 hover:underline"
                >
                  {CONTRACT_ADDRESS}
                </a>
              </div>

            </div>
          )}
        </div>

        <div className="mt-6 rounded-xl bg-slate-950 p-5">
          <div className="flex items-center justify-between">
            <p className="text-sm text-slate-400">Current message</p>

            {isCorrectNetwork && (
              <span className="flex items-center gap-2 text-xs text-green-400">
                <span className="h-2 w-2 animate-pulse rounded-full bg-green-400" />
                Listening
              </span>
            )}
          </div>

          <p className="mt-3 break-words text-xl font-medium">
            {isLoadingMessage ? "Loading..." : message}
          </p>

          <p className="mt-4 text-xs text-slate-500">
            Last updated: {lastUpdated}
          </p>
        </div>

        <div className="mt-6 rounded-xl bg-slate-950 p-5">
          <div className="flex items-center justify-between">
            <p className="font-semibold">Recent message updates</p>

            <button
              type="button"
              onClick={async () => {
                if (!window.ethereum) return;

                const provider = new BrowserProvider(window.ethereum);
                await loadMessageHistory(provider);
              }}
              className="text-sm font-semibold text-yellow-400 hover:underline"
            >
              Refresh
            </button>
          </div>

          {isLoadingHistory ? (
            <p className="mt-4 text-sm text-slate-400">Loading history...</p>
          ) : messageHistory.length === 0 ? (
            <p className="mt-4 text-sm text-slate-400">
              No recent MessageChanged events found.
            </p>
          ) : (
            <div className="mt-4 space-y-3">
              {messageHistory.map((item) => (
                <div
                  key={`${item.transactionHash}-${item.blockNumber}`}
                  className="rounded-lg border border-slate-800 bg-slate-900 p-4"
                >
                  <p className="break-words font-medium">{item.message}</p>

                  <div className="mt-2 flex items-center justify-between text-xs text-slate-500">
                    <span>Block {item.blockNumber}</span>

                    <a
                      href={`${BSC_TESTNET_EXPLORER}/tx/${item.transactionHash}`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-yellow-400 hover:underline"
                    >
                      View transaction ↗
                    </a>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="mt-6">
          <label
            htmlFor="message"
            className="mb-2 block text-sm font-medium text-slate-300"
          >
            New message
          </label>

          <input
            id="message"
            type="text"
            value={newMessage}
            onChange={(event) => setNewMessage(event.target.value)}
            placeholder="Enter a new blockchain message"
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 outline-none focus:border-yellow-400"
          />

          <button
            type="button"
            onClick={updateMessage}
            disabled={isUpdating || !walletAddress}
            className="mt-4 w-full rounded-xl border border-yellow-400 px-5 py-3 font-semibold text-yellow-400 transition hover:bg-yellow-400 hover:text-black disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isUpdating ? "Updating..." : "Update Message"}
          </button>

          {transactionHash && (
            <div className="mt-6 rounded-xl border border-green-500/30 bg-green-500/10 p-5">
              <p className="font-semibold text-green-400">
                Transaction submitted successfully
              </p>

              <p className="mt-2 break-all text-sm text-slate-300">
                {transactionHash}
              </p>

              <a
                href={`${BSC_TESTNET_EXPLORER}/tx/${transactionHash}`}
                target="_blank"
                rel="noreferrer"
                className="mt-3 inline-block text-sm font-semibold text-yellow-400 hover:underline"
              >
                View transaction on BscScan ↗
              </a>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}