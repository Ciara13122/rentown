"use client";
// Rentown — standalone rent-to-own dApp. Bespoke UI (real-estate template vibe), no shared components.
// Wallet connect + contract logic are all inline here; nothing imported from a shared kit.
import { useEffect, useMemo, useState } from "react";
import { useAccount, useConnect, useDisconnect, useChainId, useReadContract, useWriteContract, useWaitForTransactionReceipt } from "wagmi";
import { parseEther, formatEther, formatUnits, isAddress } from "viem";

const HOME = (process.env.NEXT_PUBLIC_CONTRACT_ADDRESS || "0x0") as `0x${string}`;
const ED = Number(process.env.NEXT_PUBLIC_EURC_DECIMALS || "6");
const ARC_ID = 5042002, ARC_HEX = "0x4CEF52";

const ABI = [
  { name: "create", type: "function", stateMutability: "nonpayable", inputs: [{ name: "seller", type: "address" }, { name: "item", type: "string" }, { name: "price", type: "uint256" }], outputs: [{ type: "uint256" }] },
  { name: "payInstallment", type: "function", stateMutability: "payable", inputs: [{ name: "id", type: "uint256" }], outputs: [] },
  { name: "get", type: "function", stateMutability: "view", inputs: [{ name: "id", type: "uint256" }], outputs: [{ type: "tuple", components: [{ name: "buyer", type: "address" }, { name: "seller", type: "address" }, { name: "item", type: "string" }, { name: "price", type: "uint256" }, { name: "paid", type: "uint256" }, { name: "released", type: "bool" }] }] },
  { name: "total", type: "function", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
  { name: "earnApyBps", type: "function", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
  { name: "earnDeposit", type: "function", stateMutability: "payable", inputs: [], outputs: [] },
  { name: "earnWithdraw", type: "function", stateMutability: "nonpayable", inputs: [], outputs: [] },
  { name: "earnPrincipal", type: "function", stateMutability: "view", inputs: [{ name: "u", type: "address" }], outputs: [{ type: "uint256" }] },
  { name: "earnBalanceOf", type: "function", stateMutability: "view", inputs: [{ name: "u", type: "address" }], outputs: [{ type: "uint256" }] },
  { name: "quote", type: "function", stateMutability: "view", inputs: [{ name: "u", type: "bool" }, { name: "a", type: "uint256" }], outputs: [{ type: "uint256" }] },
  { name: "swapUsdcToEurc", type: "function", stateMutability: "payable", inputs: [{ name: "minOut", type: "uint256" }], outputs: [{ type: "uint256" }] },
] as const;

const fmt = (w?: bigint, d = 2) => w === undefined ? "0.00" : Number(formatEther(w)).toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d });
const short = (a?: string) => a ? `${a.slice(0, 6)}…${a.slice(-4)}` : "";

async function ensureArc() {
  const w = (window as any).ethereum; if (!w) return;
  try { await w.request({ method: "wallet_addEthereumChain", params: [{ chainId: ARC_HEX, chainName: "Arc Testnet", nativeCurrency: { name: "USDC", symbol: "USDC", decimals: 18 }, rpcUrls: ["https://rpc.testnet.arc.network"], blockExplorerUrls: ["https://testnet.arcscan.app"] }] }); }
  catch { try { await w.request({ method: "wallet_switchEthereumChain", params: [{ chainId: ARC_HEX }] }); } catch {} }
}

export default function App() {
  const { address, isConnected } = useAccount();
  const chainId = useChainId();
  const { connectors, connect } = useConnect();
  const { disconnect } = useDisconnect();
  const [showWallets, setShowWallets] = useState(false);
  const [view, setView] = useState<"buy" | "list" | "vault">("buy");

  const [nf, setNf] = useState({ seller: "", item: "", price: "" });
  const [pay, setPay] = useState<Record<string, string>>({});
  const [dep, setDep] = useState("");
  const [swapAmt, setSwapAmt] = useState("");

  const { data: count } = useReadContract({ address: HOME, abi: ABI, functionName: "total" });
  const { data: apy } = useReadContract({ address: HOME, abi: ABI, functionName: "earnApyBps" });
  const { data: prin } = useReadContract({ address: HOME, abi: ABI, functionName: "earnPrincipal", args: address ? [address] : undefined, query: { enabled: !!address } });
  const { data: bal } = useReadContract({ address: HOME, abi: ABI, functionName: "earnBalanceOf", args: address ? [address] : undefined, query: { enabled: !!address } });
  const swapIn = useMemo(() => { try { return parseEther(swapAmt || "0"); } catch { return 0n; } }, [swapAmt]);
  const { data: swapOut } = useReadContract({ address: HOME, abi: ABI, functionName: "quote", args: [true, swapIn], query: { enabled: swapIn > 0n } });

  const { writeContract, data: tx, isPending, reset } = useWriteContract();
  const { isSuccess, isLoading: confirming } = useWaitForTransactionReceipt({ hash: tx, query: { enabled: !!tx } });
  useEffect(() => { if (isSuccess) { reset(); setNf({ seller: "", item: "", price: "" }); setDep(""); setSwapAmt(""); } }, [isSuccess]); // eslint-disable-line
  const busy = isPending || confirming;
  const n = count !== undefined ? Number(count) : 0;
  const wrongNet = isConnected && chainId !== ARC_ID;
  const apyPct = apy === undefined ? "—" : (Number(apy) / 100).toFixed(1);

  return (
    <div style={{ minHeight: "100vh", background: "#faf7f2", color: "#2b2620", fontFamily: '"Poppins","Segoe UI",sans-serif' }}>
      <header style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "18px 7vw", borderBottom: "1px solid #ece4d8" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span style={{ width: 38, height: 38, borderRadius: 10, background: "#1f6f54", color: "#fff", display: "grid", placeItems: "center", fontSize: 20 }}>🔑</span>
          <span style={{ fontFamily: 'Georgia,serif', fontSize: 22, fontWeight: 700, letterSpacing: "-.02em" }}>Rentown</span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          {wrongNet && <button onClick={ensureArc} style={{ background: "#c2410c", color: "#fff", border: 0, padding: "8px 14px", borderRadius: 999, fontWeight: 600, fontSize: 13, cursor: "pointer" }}>Switch to Arc</button>}
          {isConnected ? (
            <div style={{ position: "relative" }}>
              <button onClick={() => setShowWallets(s => !s)} style={{ background: "#1f6f54", color: "#fff", border: 0, padding: "10px 16px", borderRadius: 999, fontWeight: 600, fontSize: 13, cursor: "pointer" }}>{short(address)} ▾</button>
              {showWallets && <div style={{ position: "absolute", right: 0, top: "115%", background: "#fff", border: "1px solid #ece4d8", borderRadius: 10, padding: 6, boxShadow: "0 12px 30px rgba(0,0,0,.1)", zIndex: 20 }}><button onClick={() => { disconnect(); setShowWallets(false); }} style={{ background: "none", border: 0, color: "#c2410c", fontWeight: 600, padding: "8px 14px", cursor: "pointer" }}>Disconnect</button></div>}
            </div>
          ) : (
            <div style={{ position: "relative" }}>
              <button onClick={() => setShowWallets(s => !s)} style={{ background: "#1f6f54", color: "#fff", border: 0, padding: "10px 20px", borderRadius: 999, fontWeight: 600, fontSize: 14, cursor: "pointer" }}>Connect wallet</button>
              {showWallets && <div style={{ position: "absolute", right: 0, top: "115%", background: "#fff", border: "1px solid #ece4d8", borderRadius: 12, padding: 8, minWidth: 200, boxShadow: "0 12px 30px rgba(0,0,0,.12)", zIndex: 20 }}>
                {connectors.map(c => <button key={c.uid} onClick={() => { connect({ connector: c }); setShowWallets(false); }} style={{ display: "block", width: "100%", textAlign: "left", background: "none", border: 0, padding: "10px 12px", borderRadius: 8, fontWeight: 500, cursor: "pointer" }}>{c.name}</button>)}
              </div>}
            </div>
          )}
        </div>
      </header>

      <section style={{ padding: "56px 7vw 32px", display: "grid", gridTemplateColumns: "1.1fr .9fr", gap: 48, alignItems: "center" }}>
        <div>
          <div style={{ color: "#1f6f54", fontWeight: 600, letterSpacing: ".18em", textTransform: "uppercase", fontSize: 12, marginBottom: 16 }}>Rent-to-own, on-chain</div>
          <h1 style={{ fontFamily: 'Georgia,serif', fontSize: 52, lineHeight: 1.05, fontWeight: 700, margin: 0 }}>Own your place,<br />one payment at a time.</h1>
          <p style={{ color: "#6b6357", fontSize: 17, marginTop: 18, maxWidth: 460 }}>Set up a rent-to-own plan in USDC. Pay installments toward ownership — transparent, escrowed, and settled on Arc.</p>
          <div style={{ display: "flex", gap: 10, marginTop: 26 }}>
            {([["buy", "Start a plan"], ["list", "Browse plans"], ["vault", "Earn & swap"]] as const).map(([k, l]) =>
              <button key={k} onClick={() => setView(k)} style={{ padding: "12px 22px", borderRadius: 999, fontWeight: 600, fontSize: 14, cursor: "pointer", border: view === k ? "0" : "1px solid #d8cfc0", background: view === k ? "#1f6f54" : "transparent", color: view === k ? "#fff" : "#2b2620" }}>{l}</button>)}
          </div>
        </div>
        <div style={{ background: "linear-gradient(135deg,#1f6f54,#2f9c77)", borderRadius: 24, minHeight: 280, display: "grid", placeItems: "center", color: "#eafff5", padding: 28, textAlign: "center" }}>
          <div>
            <div style={{ fontSize: 56 }}>🏡</div>
            <div style={{ fontFamily: 'Georgia,serif', fontSize: 26, marginTop: 8 }}>{n} active plans</div>
            <div style={{ opacity: .85, marginTop: 4 }}>Vault APY {apyPct}%</div>
          </div>
        </div>
      </section>

      <main style={{ padding: "8px 7vw 70px", maxWidth: 760 }}>
        {view === "buy" && (
          <div style={card}>
            <h2 style={h2}>Open a rent-to-own plan</h2>
            <label style={lbl}>Seller / landlord address</label>
            <input value={nf.seller} onChange={e => setNf(v => ({ ...v, seller: e.target.value }))} placeholder="0x…" style={inp} />
            <label style={lbl}>Property / item</label>
            <input value={nf.item} onChange={e => setNf(v => ({ ...v, item: e.target.value }))} placeholder="e.g. Apt 4B, 12 Maple St" style={inp} />
            <label style={lbl}>Total price (USDC)</label>
            <input value={nf.price} onChange={e => setNf(v => ({ ...v, price: e.target.value }))} type="number" placeholder="0.00" style={inp} />
            <button disabled={!isConnected || busy || !isAddress(nf.seller) || !(Number(nf.price) > 0)} onClick={() => writeContract({ address: HOME, abi: ABI, functionName: "create", args: [nf.seller as `0x${string}`, nf.item, parseEther(nf.price || "0")] })} style={btn(busy || !isAddress(nf.seller))}>{busy ? "Confirming…" : "Create plan 🔑"}</button>
          </div>
        )}

        {view === "list" && (
          <div style={{ display: "grid", gap: 14 }}>
            {n === 0 && <div style={{ ...card, textAlign: "center", color: "#9a9080" }}>No plans yet — be the first 🏡</div>}
            {Array.from({ length: n }, (_, i) => BigInt(n - 1 - i)).map(id => (
              <PlanCard key={id.toString()} id={id} busy={busy} pay={pay[id.toString()] || ""} setPay={(v) => setPay(p => ({ ...p, [id.toString()]: v }))} onPay={(amt) => writeContract({ address: HOME, abi: ABI, functionName: "payInstallment", args: [id], value: parseEther(amt || "0") })} />
            ))}
          </div>
        )}

        {view === "vault" && (
          <div style={{ display: "grid", gap: 14 }}>
            <div style={card}>
              <h2 style={h2}>Earn {apyPct}% on idle USDC</h2>
              <div style={{ display: "flex", gap: 16, margin: "6px 0 14px", color: "#6b6357", fontSize: 14 }}>
                <span>Principal <b style={{ color: "#1f6f54" }}>${fmt(prin as bigint)}</b></span>
                <span>Balance <b style={{ color: "#1f6f54" }}>${fmt(bal as bigint)}</b></span>
              </div>
              <input value={dep} onChange={e => setDep(e.target.value)} type="number" placeholder="USDC to deposit" style={inp} />
              <div style={{ display: "flex", gap: 10 }}>
                <button disabled={!isConnected || busy || !(Number(dep) > 0)} onClick={() => writeContract({ address: HOME, abi: ABI, functionName: "earnDeposit", value: parseEther(dep || "0") })} style={btn(busy)}>{busy ? "…" : "Deposit"}</button>
                <button disabled={busy || !(prin && (prin as bigint) > 0n)} onClick={() => writeContract({ address: HOME, abi: ABI, functionName: "earnWithdraw" })} style={{ ...btn(busy), background: "transparent", color: "#1f6f54", border: "1px solid #1f6f54" }}>Withdraw all</button>
              </div>
            </div>
            <div style={card}>
              <h2 style={h2}>Swap USDC → EURC</h2>
              <input value={swapAmt} onChange={e => setSwapAmt(e.target.value)} type="number" placeholder="USDC amount" style={inp} />
              <div style={{ color: "#6b6357", fontSize: 14, marginBottom: 12 }}>You receive ≈ <b style={{ color: "#1f6f54" }}>{swapOut !== undefined ? Number(formatUnits(swapOut as bigint, ED)).toLocaleString(undefined, { maximumFractionDigits: 4 }) : "0"} EURC</b></div>
              <button disabled={!isConnected || busy || !(swapIn > 0n)} onClick={() => writeContract({ address: HOME, abi: ABI, functionName: "swapUsdcToEurc", args: [0n], value: swapIn })} style={btn(busy)}>{busy ? "…" : "Swap"}</button>
            </div>
          </div>
        )}
      </main>

      <footer style={{ borderTop: "1px solid #ece4d8", padding: "22px 7vw", color: "#9a9080", fontSize: 13 }}>Built on <a href="https://arc.network" target="_blank" rel="noopener noreferrer" style={{ color: "#1f6f54", textDecoration: "none" }}>Arc Network</a></footer>
    </div>
  );
}

function PlanCard({ id, busy, pay, setPay, onPay }: { id: bigint; busy: boolean; pay: string; setPay: (v: string) => void; onPay: (amt: string) => void }) {
  const { data } = useReadContract({ address: HOME, abi: ABI, functionName: "get", args: [id] });
  if (!data) return null;
  const it = data as any;
  const price = it.price as bigint, paid = it.paid as bigint;
  const pct = price > 0n ? Math.min(100, Number((paid * 100n) / price)) : 0;
  return (
    <div style={card}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "start", gap: 12 }}>
        <div>
          <div style={{ fontFamily: 'Georgia,serif', fontSize: 18, fontWeight: 700 }}>{it.item || `Plan #${id}`}</div>
          <div style={{ color: "#9a9080", fontSize: 12, marginTop: 2 }}>Seller {short(it.seller)}</div>
        </div>
        <span style={{ background: it.released ? "#dcfce7" : "#fef3c7", color: it.released ? "#166534" : "#92400e", fontSize: 12, fontWeight: 600, padding: "4px 10px", borderRadius: 999 }}>{it.released ? "Owned ✓" : `${pct}% paid`}</span>
      </div>
      <div style={{ height: 8, background: "#efe7da", borderRadius: 999, margin: "12px 0" }}><div style={{ width: `${pct}%`, height: "100%", background: "#1f6f54", borderRadius: 999 }} /></div>
      <div style={{ color: "#6b6357", fontSize: 14, marginBottom: 10 }}>${fmt(paid)} / ${fmt(price)} USDC</div>
      {!it.released && <div style={{ display: "flex", gap: 8 }}>
        <input value={pay} onChange={e => setPay(e.target.value)} type="number" placeholder="Installment USDC" style={{ ...inp, marginBottom: 0 }} />
        <button disabled={busy || !(Number(pay) > 0)} onClick={() => onPay(pay)} style={{ ...btn(busy), width: "auto", padding: "0 22px", marginTop: 0 }}>{busy ? "…" : "Pay"}</button>
      </div>}
    </div>
  );
}

const card: React.CSSProperties = { background: "#fff", border: "1px solid #ece4d8", borderRadius: 18, padding: "22px 24px", boxShadow: "0 6px 24px rgba(120,90,40,.05)" };
const h2: React.CSSProperties = { fontFamily: 'Georgia,serif', fontSize: 21, fontWeight: 700, margin: "0 0 14px" };
const lbl: React.CSSProperties = { display: "block", fontSize: 13, color: "#6b6357", margin: "10px 0 6px", fontWeight: 500 };
const inp: React.CSSProperties = { width: "100%", boxSizing: "border-box", background: "#faf7f2", border: "1px solid #e3d9c8", borderRadius: 12, padding: "12px 14px", fontSize: 15, marginBottom: 8, outline: "none" };
const btn = (disabled?: boolean): React.CSSProperties => ({ width: "100%", marginTop: 10, background: "#1f6f54", color: "#fff", border: 0, borderRadius: 12, padding: "13px 0", fontSize: 15, fontWeight: 600, cursor: disabled ? "not-allowed" : "pointer", opacity: disabled ? .5 : 1 });
