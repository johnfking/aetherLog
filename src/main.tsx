import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { save } from "@tauri-apps/plugin-dialog";
import {
  Radio,
  BookOpen,
  ChartNoAxesColumn,
  Settings,
  Search,
  Plus,
  Download,
  Upload,
  Trash2,
  Pencil,
  Check,
  Activity,
  Clock,
  Signal,
  X,
  Globe,
} from "lucide-react";
import "./style.css";
type Qso = {
  id: number | null;
  call: string;
  utc: string;
  freq_hz: number;
  band: string;
  mode: string;
  rst_sent: string;
  rst_received: string;
  name: string;
  grid: string;
  notes: string;
};
type Slice = { receiver: number; freq_hz: number | null; mode: string | null };
type RadioState = {
  status: string;
  endpoint: string;
  message: string;
  slices: Record<string, Slice>;
};
const native = isTauri(),
  utc = () => new Date().toISOString().slice(0, 19),
  formatFreq = (hz: number) => (hz / 1e6).toFixed(3);
const ranges: [number, number, string][] = [
  [1.8, 2, "160m"],
  [3.5, 4, "80m"],
  [5, 5.5, "60m"],
  [7, 7.3, "40m"],
  [10.1, 10.15, "30m"],
  [14, 14.35, "20m"],
  [18.068, 18.168, "17m"],
  [21, 21.45, "15m"],
  [24.89, 24.99, "12m"],
  [28, 29.7, "10m"],
  [50, 54, "6m"],
  [144, 148, "2m"],
  [420, 450, "70cm"],
];
const band = (hz: number) =>
  ranges.find(([a, b]) => hz / 1e6 >= a && hz / 1e6 <= b)?.[2] ?? "Other";
const blank = (): Qso => ({
  id: null,
  call: "",
  utc: utc(),
  freq_hz: 0,
  band: "",
  mode: "USB",
  rst_sent: "59",
  rst_received: "59",
  name: "",
  grid: "",
  notes: "",
});
const emptyRadio: RadioState = {
  status: "disconnected",
  endpoint: "",
  message: "",
  slices: {},
};
const sample: Qso[] = [
  ["K1ABC", 14250000, "USB", "Alex", "FN42"],
  ["W7XYZ", 7074000, "FT8", "", "CN87"],
  ["VE3DEMO", 14074000, "FT8", "", "FN03"],
  ["N0TEST", 21025000, "CW", "Sam", "EM29"],
].map(([call, freq, mode, name, grid], i) => ({
  ...blank(),
  id: i + 1,
  call: String(call),
  freq_hz: Number(freq),
  band: band(Number(freq)),
  mode: String(mode),
  name: String(name),
  grid: String(grid),
  utc: new Date(Date.now() - i * 1370000).toISOString().slice(0, 19),
}));
function stored(): Qso[] {
  try {
    return (
      JSON.parse(localStorage.getItem("aetherlog-preview") ?? "null") ?? sample
    );
  } catch {
    return sample;
  }
}
function App() {
  const [qsos, setQsos] = useState<Qso[]>(native ? [] : stored),
    [q, setQ] = useState<Qso>(blank),
    [freq, setFreq] = useState(""),
    [page, setPage] = useState("Logbook"),
    [query, setQuery] = useState(""),
    [filter, setFilter] = useState("All bands"),
    [modeFilter, setModeFilter] = useState("All modes"),
    [radio, setRadio] = useState<RadioState>(emptyRadio),
    [host, setHost] = useState(
      localStorage.getItem("aetherlog-host") || "127.0.0.1",
    ),
    [port, setPort] = useState(
      localStorage.getItem("aetherlog-port") || "50001",
    ),
    [rx, setRx] = useState("0"),
    [sync, setSync] = useState(true),
    [notice, setNotice] = useState(""),
    [err, setErr] = useState(""),
    [busy, setBusy] = useState(false),
    [now, setNow] = useState(utc()),
    [deleting, setDeleting] = useState<Qso | null>(null);
  const fileRef = useRef<HTMLInputElement>(null),
    callRef = useRef<HTMLInputElement>(null);
  const slice = radio.slices[rx];
  const update = <K extends keyof Qso>(key: K, value: Qso[K]) =>
    setQ((prev) => ({ ...prev, [key]: value }));
  const refresh = async () => {
    if (native) setQsos(await invoke<Qso[]>("list_qsos"));
  };
  useEffect(() => {
    refresh().catch((e) => setErr(String(e)));
    if (!native) return;
    let done = false;
    let off: (() => void) | undefined;
    listen<RadioState>("radio-state", (e) => setRadio(e.payload))
      .then((fn) => {
        if (done) fn();
        else off = fn;
      })
      .catch((e) => setErr(String(e)));
    return () => {
      done = true;
      off?.();
    };
  }, []);
  useEffect(() => {
    const id = setInterval(() => setNow(utc()), 1000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    if (!native)
      localStorage.setItem("aetherlog-preview", JSON.stringify(qsos));
  }, [qsos]);
  useEffect(() => {
    if (
      sync &&
      q.id === null &&
      slice?.freq_hz &&
      radio.status === "connected"
    ) {
      setFreq((slice.freq_hz / 1e6).toFixed(6));
      setQ((old) => ({
        ...old,
        freq_hz: slice.freq_hz!,
        band: band(slice.freq_hz!),
        mode: slice.mode || old.mode,
      }));
    }
  }, [slice?.freq_hz, slice?.mode, sync, q.id, radio.status]);
  useEffect(() => {
    if (notice) {
      const id = setTimeout(() => setNotice(""), 4500);
      return () => clearTimeout(id);
    }
  }, [notice]);
  const reset = () => {
    const draft = blank();
    if (sync && slice?.freq_hz && radio.status === "connected") {
      draft.freq_hz = slice.freq_hz;
      draft.band = band(slice.freq_hz);
      draft.mode = slice.mode ?? draft.mode;
    }
    setQ(draft);
    setFreq(draft.freq_hz ? (draft.freq_hz / 1e6).toFixed(6) : "");
    setErr("");
    setTimeout(() => callRef.current?.focus(), 0);
  };
  const saveQso = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    const hz = Math.round(Number(freq) * 1e6),
      call = q.call.trim().toUpperCase();
    if (
      !/^[A-Z0-9/]{1,20}$/.test(call) ||
      !Number.isFinite(hz) ||
      hz <= 0 ||
      !q.utc
    ) {
      setErr("Enter a callsign, valid frequency and UTC date/time.");
      return;
    }
    const data = {
      ...q,
      call,
      freq_hz: hz,
      band: band(hz),
      utc: q.utc.length === 16 ? q.utc + ":00" : q.utc,
    };
    setBusy(true);
    try {
      if (native) {
        await invoke("save_qso", { qso: data });
        await refresh();
      } else {
        setQsos((prev) =>
          [
            ...prev.filter((v) => v.id !== data.id),
            { ...data, id: data.id ?? Date.now() },
          ].sort((a, b) => b.utc.localeCompare(a.utc)),
        );
      }
      setNotice(q.id ? "Contact updated" : "Contact logged");
      reset();
    } catch (e) {
      setErr(String(e));
    } finally {
      setBusy(false);
    }
  };
  const edit = (item: Qso) => {
    setPage("Logbook");
    setQ({ ...item });
    setFreq((item.freq_hz / 1e6).toFixed(6));
    setErr("");
    setNotice("Editing " + item.call);
  };
  const deleteQso = async () => {
    if (!deleting) return;
    try {
      if (native) {
        await invoke("delete_qso", { id: deleting.id });
        await refresh();
      } else setQsos((prev) => prev.filter((i) => i.id !== deleting.id));
      if (q.id === deleting.id) reset();
      setNotice("Contact deleted");
      setDeleting(null);
    } catch (e) {
      setErr(String(e));
    }
  };
  const connect = async () => {
    setErr("");
    try {
      if (!native) {
        setErr("Radio connectivity requires the Tauri desktop application.");
        return;
      }
      if (
        !Number.isInteger(Number(port)) ||
        Number(port) < 1 ||
        Number(port) > 65535
      )
        throw Error("Invalid port");
      localStorage.setItem("aetherlog-host", host);
      localStorage.setItem("aetherlog-port", port);
      await invoke("connect_radio", { host, port: Number(port) });
    } catch (e) {
      setErr(String(e));
    }
  };
  const disconnect = async () => {
    try {
      await invoke("disconnect_radio");
    } catch (e) {
      setErr(String(e));
    }
  };
  const importFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    try {
      if (!native) throw Error("ADIF import requires the desktop application.");
      if (f.size > 25 * 1024 * 1024) throw Error("File exceeds 25 MB.");
      const result = await invoke<{ imported: number; duplicates: number }>(
        "import_adif",
        { text: await f.text() },
      );
      await refresh();
      setNotice(
        `Imported ${result.imported}; skipped ${result.duplicates} duplicates.`,
      );
    } catch (e) {
      setErr(String(e));
    }
  };
  const exportFile = async () => {
    try {
      if (!native) throw Error("ADIF export requires the desktop application.");
      const path = await save({
        defaultPath: "aetherlog.adi",
        filters: [{ name: "ADIF", extensions: ["adi", "adif"] }],
      });
      if (path) {
        await invoke("export_adif", { path });
        setNotice("ADIF exported");
      }
    } catch (e) {
      setErr(String(e));
    }
  };
  const filtered = qsos.filter(
    (i) =>
      (filter === "All bands" || i.band === filter) &&
      (modeFilter === "All modes" || i.mode === modeFilter) &&
      [i.call, i.name, i.grid, i.notes].some((v) =>
        v.toLowerCase().includes(query.toLowerCase()),
      ),
  );
  const uniqueCalls = new Set(qsos.map((i) => i.call)).size,
    bands = [...new Set(qsos.map((i) => i.band))].sort(),
    modes = [...new Set(qsos.map((i) => i.mode))].sort(),
    today = qsos.filter((i) => i.utc.slice(0, 10) === now.slice(0, 10)).length;
  const previous = qsos.filter(
    (i) => i.call === q.call.toUpperCase() && i.id !== q.id,
  );
  const nav = [
    ["Logbook", BookOpen],
    ["Statistics", ChartNoAxesColumn],
    ["Radio setup", Settings],
  ] as const;
  return (
    <div className="layout">
      <aside>
        <div className="brand">
          <div className="brandmark">
            <Radio size={23} />
          </div>
          <div>
            Aether<span>Log</span>
            <small>AMATEUR RADIO</small>
          </div>
        </div>
        <div className="nav">
          {nav.map(([name, Icon]) => (
            <button
              key={name}
              className={page === name ? "selected" : ""}
              onClick={() => {
                setPage(name);
                setErr("");
              }}
            >
              <Icon size={19} />
              {name}
            </button>
          ))}
        </div>
        <div className="sidebottom">
          <div className="station">
            <div
              className={"dot " + (radio.status === "connected" ? "on" : "")}
            />
            <div>
              <b>
                {radio.status === "connected"
                  ? "TCI connected"
                  : "Radio offline"}
              </b>
              <small>
                {radio.status === "connected"
                  ? radio.endpoint
                  : "Manual logging ready"}
              </small>
            </div>
          </div>
          <div className="version">AetherLog v0.1.0</div>
        </div>
      </aside>
      <main>
        <header>
          <div>
            <div className="crumb">STATION / {page.toUpperCase()}</div>
            <h1>{page}</h1>
          </div>
          <div className="headright">
            <Clock size={17} />
            <div>
              <b>
                {now.slice(11, 19)} <span>UTC</span>
              </b>
              <small>{now.slice(0, 10)}</small>
            </div>
            <button className="ghost" onClick={() => setPage("Radio setup")}>
              <Signal size={17} />
              {radio.status === "connected" ? "Connected" : "Connect radio"}
            </button>
          </div>
        </header>
        {!native && (
          <div className="preview">
            Browser preview · fictional sample contacts, stored only in this
            browser. Radio and ADIF require the desktop app.
          </div>
        )}
        {notice && (
          <div className="notice">
            <Check size={17} />
            {notice}
            <button onClick={() => setNotice("")} aria-label="Dismiss">
              <X size={16} />
            </button>
          </div>
        )}
        {err && (
          <div className="error" role="alert">
            {err}
            <button onClick={() => setErr("")} aria-label="Dismiss error">
              <X size={16} />
            </button>
          </div>
        )}
        {page === "Logbook" && (
          <>
            <section className="radio-strip">
              <div className="radio-status">
                <Radio size={20} />
                <div>
                  <b>{radio.status === "connected" ? "LIVE RADIO" : "RADIO"}</b>
                  <small>
                    {radio.status === "connected"
                      ? "AetherSDR / TCI"
                      : "Disconnected"}
                  </small>
                </div>
              </div>
              <div className="frequency">
                {slice?.freq_hz && radio.status === "connected"
                  ? formatFreq(slice.freq_hz)
                  : "—.———"}{" "}
                <small>MHz</small>
              </div>
              <div className="radiomode">
                <span>MODE</span>
                <b>{slice?.mode ?? "—"}</b>
              </div>
              <div className="radiomode">
                <span>BAND</span>
                <b>{slice?.freq_hz ? band(slice.freq_hz) : "—"}</b>
              </div>
              <label className="rx">
                RX
                <select value={rx} onChange={(e) => setRx(e.target.value)}>
                  {[...new Set(["0", ...Object.keys(radio.slices)])].map(
                    (k) => (
                      <option key={k} value={k}>
                        {Number(k) + 1}
                      </option>
                    ),
                  )}
                </select>
              </label>
              <label className="sync">
                <input
                  type="checkbox"
                  checked={sync}
                  onChange={(e) => setSync(e.target.checked)}
                />{" "}
                Follow radio
              </label>
            </section>
            <div className="metrics">
              {[
                ["Total QSOs", qsos.length, BookOpen],
                ["Today", today, Activity],
                ["Unique calls", uniqueCalls, Globe],
                ["Bands worked", bands.length, Signal],
              ].map(([label, value, Icon]) => {
                const I = Icon as typeof Radio;
                return (
                  <div className="metric" key={String(label)}>
                    <div>
                      <span>{String(label)}</span>
                      <strong>{String(value)}</strong>
                    </div>
                    <I size={20} />
                  </div>
                );
              })}
            </div>
            <section className="panel entry">
              <div className="panelhead">
                <div>
                  <h2>{q.id ? "Edit contact" : "Log a contact"}</h2>
                  <p>
                    {q.id
                      ? "Update your existing QSO"
                      : "Enter a callsign and contact details."}
                  </p>
                </div>
                <button className="ghost" onClick={reset}>
                  <Plus size={16} /> New
                </button>
              </div>
              <form onSubmit={saveQso}>
                <div className="fields primary">
                  <label>
                    Callsign
                    <input
                      ref={callRef}
                      className="call"
                      placeholder="W1ABC"
                      maxLength={20}
                      required
                      value={q.call}
                      onChange={(e) =>
                        update("call", e.target.value.toUpperCase())
                      }
                    />
                  </label>
                  <label>
                    Frequency (MHz)
                    <input
                      type="number"
                      min="0.000001"
                      step="0.000001"
                      value={freq}
                      required
                      placeholder="14.250000"
                      onChange={(e) => {
                        setSync(false);
                        setFreq(e.target.value);
                      }}
                    />
                  </label>
                  <label>
                    Mode
                    <input
                      list="mode-list"
                      value={q.mode}
                      onChange={(e) =>
                        update("mode", e.target.value.toUpperCase())
                      }
                      required
                    />
                    <datalist id="mode-list">
                      {[
                        "USB",
                        "LSB",
                        "CW",
                        "FT8",
                        "FT4",
                        "AM",
                        "FM",
                        "RTTY",
                        "SSB",
                        "DIGU",
                        "DIGL",
                        "MFSK",
                        "PSK31",
                        "JS8",
                      ].map((m) => (
                        <option key={m}>{m}</option>
                      ))}
                    </datalist>
                  </label>
                  <label>
                    Date & time (UTC)
                    <input
                      type="datetime-local"
                      step="1"
                      required
                      value={q.utc}
                      onChange={(e) => update("utc", e.target.value)}
                    />
                  </label>
                </div>
                <div className="fields secondary">
                  <label>
                    RST sent
                    <input
                      value={q.rst_sent}
                      onChange={(e) => update("rst_sent", e.target.value)}
                    />
                  </label>
                  <label>
                    RST received
                    <input
                      value={q.rst_received}
                      onChange={(e) => update("rst_received", e.target.value)}
                    />
                  </label>
                  <label>
                    Operator name
                    <input
                      placeholder="Name"
                      value={q.name}
                      onChange={(e) => update("name", e.target.value)}
                    />
                  </label>
                  <label>
                    Grid square
                    <input
                      placeholder="FM19"
                      value={q.grid}
                      onChange={(e) =>
                        update("grid", e.target.value.toUpperCase())
                      }
                    />
                  </label>
                  <label>
                    Notes
                    <input
                      placeholder="QSO notes"
                      value={q.notes}
                      onChange={(e) => update("notes", e.target.value)}
                    />
                  </label>
                </div>
                <div className="formfoot">
                  <span>
                    {previous.length
                      ? `Worked ${q.call} ${previous.length} time(s) · last ${previous[0].utc.slice(0, 10)}`
                      : "Contact time is stored in UTC."}
                  </span>
                  <button
                    type="button"
                    className="ghost"
                    onClick={() => update("utc", utc())}
                  >
                    <Clock size={15} /> Now
                  </button>
                  <button className="primarybtn" disabled={busy}>
                    <Check size={18} />
                    {q.id ? "Save changes" : "Log QSO"}
                  </button>
                </div>
              </form>
            </section>
            <section className="panel history">
              <div className="panelhead">
                <div>
                  <h2>
                    Contact history <span className="count">{qsos.length}</span>
                  </h2>
                  <p>{filtered.length} contacts displayed</p>
                </div>
                <div className="actions">
                  <input
                    ref={fileRef}
                    type="file"
                    accept=".adi,.adif"
                    hidden
                    onChange={importFile}
                  />
                  <button
                    className="ghost"
                    onClick={() => fileRef.current?.click()}
                  >
                    <Upload size={16} /> Import
                  </button>
                  <button className="ghost" onClick={exportFile}>
                    <Download size={16} /> Export
                  </button>
                </div>
              </div>
              <div className="filters">
                <div className="search">
                  <Search size={17} />
                  <input
                    placeholder="Search callsign, name or notes"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                </div>
                <select
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                >
                  {["All bands", ...bands].map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
                <select
                  value={modeFilter}
                  onChange={(e) => setModeFilter(e.target.value)}
                >
                  {["All modes", ...modes].map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </div>
              <div className="tablewrap">
                <table>
                  <thead>
                    <tr>
                      <th>CALLSIGN</th>
                      <th>DATE / UTC</th>
                      <th>FREQUENCY</th>
                      <th>BAND</th>
                      <th>MODE</th>
                      <th>RST S/R</th>
                      <th>NAME / GRID</th>
                      <th> </th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((i) => (
                      <tr key={i.id}>
                        <td className="callsign">{i.call}</td>
                        <td>{i.utc.replace("T", " ")}</td>
                        <td className="mono">{formatFreq(i.freq_hz)}</td>
                        <td>
                          <span className="pill">{i.band}</span>
                        </td>
                        <td>{i.mode}</td>
                        <td>
                          {i.rst_sent}/{i.rst_received}
                        </td>
                        <td>
                          {i.name || "—"} <small>{i.grid}</small>
                        </td>
                        <td>
                          <div className="rowbuttons">
                            <button
                              aria-label={"Edit " + i.call}
                              onClick={() => edit(i)}
                            >
                              <Pencil size={15} />
                            </button>
                            <button
                              aria-label={"Delete " + i.call}
                              onClick={() => setDeleting(i)}
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!filtered.length && (
                  <div className="empty">
                    <BookOpen size={30} />
                    <b>
                      {qsos.length
                        ? "No matching contacts"
                        : "Your logbook is empty"}
                    </b>
                    <span>
                      {qsos.length
                        ? "Clear the filters to see more contacts."
                        : "Log your first contact to get started."}
                    </span>
                  </div>
                )}
              </div>
            </section>
          </>
        )}
        {page === "Radio setup" && (
          <section className="panel config">
            <div className="panelhead">
              <div>
                <h2>AetherSDR TCI</h2>
                <p>Read-only radio synchronization over WebSocket.</p>
              </div>
              <span className={"status " + radio.status}>{radio.status}</span>
            </div>
            <div className="configbody">
              <label>
                Host
                <input
                  value={host}
                  onChange={(e) => setHost(e.target.value)}
                  placeholder="127.0.0.1"
                />
              </label>
              <label>
                Port
                <input
                  type="number"
                  min="1"
                  max="65535"
                  value={port}
                  onChange={(e) => setPort(e.target.value)}
                />
              </label>
              <div className="help">
                Enable the TCI Server applet in AetherSDR. The default port is
                50001. Use the IP address of the computer running AetherSDR, not
                the radio itself.
              </div>
              <div className="actions">
                <button
                  className="primarybtn"
                  onClick={connect}
                  disabled={
                    radio.status === "connecting" ||
                    radio.status === "connected"
                  }
                >
                  <Radio size={18} /> Connect
                </button>
                <button
                  className="ghost"
                  onClick={disconnect}
                  disabled={radio.status === "disconnected" || !native}
                >
                  Disconnect
                </button>
              </div>
              {radio.message && <p className="error">{radio.message}</p>}
              <h3>Receivers</h3>
              {Object.values(radio.slices).map((s) => (
                <div key={s.receiver} className="slice">
                  <b>RX {s.receiver + 1}</b>
                  <span>
                    {s.freq_hz
                      ? formatFreq(s.freq_hz) + " MHz"
                      : "Waiting for frequency"}
                  </span>
                  <span>{s.mode ?? "—"}</span>
                </div>
              ))}
              {!Object.keys(radio.slices).length && (
                <p className="muted">No receiver state received.</p>
              )}
            </div>
          </section>
        )}
        {page === "Statistics" && (
          <div className="statgrid">
            {[
              ["Contacts by band", bands, "band"],
              ["Contacts by mode", modes, "mode"],
            ].map(([title, labels, key]) => (
              <section className="panel stats" key={String(title)}>
                <h2>{String(title)}</h2>
                {(labels as string[]).map((label) => {
                  const n = qsos.filter(
                    (q) => q[key as "band" | "mode"] === label,
                  ).length;
                  return (
                    <div className="barrow" key={label}>
                      <b>{label}</b>
                      <div className="bartrack">
                        <div style={{ width: (n / qsos.length) * 100 + "%" }} />
                      </div>
                      <span>{n}</span>
                    </div>
                  );
                })}
                {!(labels as string[]).length && (
                  <p className="muted">No contacts logged yet.</p>
                )}
              </section>
            ))}
            <section className="panel stats">
              <h2>Activity summary</h2>
              <p>
                Total contacts: <b>{qsos.length}</b>
              </p>
              <p>
                Unique callsigns: <b>{uniqueCalls}</b>
              </p>
              <p>
                Contacts today: <b>{today}</b>
              </p>
            </section>
          </div>
        )}
      </main>
      {deleting && (
        <div
          className="overlay"
          role="dialog"
          aria-modal="true"
          aria-label="Delete contact"
        >
          <div className="modal">
            <h2>Delete {deleting.call}?</h2>
            <p>This removes the contact from your logbook.</p>
            <div className="actions">
              <button className="ghost" onClick={() => setDeleting(null)}>
                Cancel
              </button>
              <button className="danger" onClick={deleteQso}>
                <Trash2 size={16} /> Delete contact
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
