// La pagina dei venditori: entrare, inserire un ticket di carta a mano con la
// sua foto, vedere gli ultimi inseriti, cercarne uno e cambiarne data, ora,
// persone e soldi (un'escursione rinviata).
//
// La pagina e' l'app "Isla Ticket", in un repository suo (isla-ticket, 17
// ottobre 2026): sta a .../isla-ticket/ e carica questo file da ../isla/.
// I link verso il sito di Isla partono quindi da dove sta QUESTO file
// (SITO), non dalla pagina.
//
// Solo in italiano: la usano Jack e Francesca, non i clienti.
//
// Il database e le sue regole stanno in supabase/schema.sql. Qui non c'e'
// nessun controllo di sicurezza vero: anche se qualcuno cambiasse questo file,
// chi non sta nella tabella `sellers` non legge e non scrive niente. I
// controlli di questa pagina servono a non sbagliare, non a proteggere.

// ─── I paesi e il telefono ───────────────────────────────────────────────────
// PAESI e telefonoE164() stanno in telefono.js: li usa anche la finestra del
// ticket del cliente, e il numero deve uscire uguale da tutte e due le parti.

// "altro" = escursione che nel catalogo non c'e': si salva lo stesso, e cosa
// sia lo si scrive nelle note (il salvataggio lo chiede).
const ESCURSIONE_ALTRO = "altro";

const $ = sel => document.querySelector(sel);

// La cartella di Isla, ricavata dall'indirizzo di questo file.
const SITO = new URL(".", document.currentScript.src);

const els = {
  loading: $("[data-vend-loading]"),
  login: $("[data-vend-login]"),
  loginForm: $("[data-login-form]"),
  loginMsg: $("[data-login-msg]"),
  work: $("[data-vend-work]"),
  sellerName: $("[data-seller-name]"),
  logout: $("[data-logout]"),
  form: $("[data-ticket-form]"),
  photo: $("#tPhoto"),
  photoCam: $("#tPhotoCam"),
  preview: $("[data-photo-preview]"),
  aiMsg: $("[data-ai-msg]"),
  exc: $("#tExc"),
  optionWrap: $("[data-option-wrap]"),
  optionLabel: $("[data-option-label]"),
  option: $("#tOption"),
  companyWrap: $("[data-company-wrap]"),
  company: $("#tCompany"),
  unitsWrap: $("[data-units-wrap]"),
  unitsLabel: $("[data-units-label]"),
  units: $("[data-units]"),
  // La casella del transfer sta nella pagina di isla-ticket: finche' quella
  // vecchia e' in cache puo' mancare, e il modulo deve funzionare lo stesso.
  transferWrap: $("[data-transfer-wrap]"),
  transfer: $("#tTransfer"),
  seller: $("#tSeller"),
  nation: $("#tNation"),
  prefix: $("#tPrefix"),
  phone: $("#tPhone"),
  phoneOut: $("[data-phone-out]"),
  phoneOk: $("[data-phone-ok]"),
  total: $("#tTotal"),
  deposit: $("#tDeposit"),
  rest: $("#tRest"),
  moneyWarn: $("[data-money-warn]"),
  moneyInfo: $("[data-money-info]"),
  payment: $("#tPayment"),
  msg: $("[data-ticket-msg]"),
  save: $("[data-ticket-save]"),
  recent: $("[data-recent]"),
  recentTitle: $("[data-recent-title]"),
  searchForm: $("[data-search-form]"),
  searchReset: $("[data-search-reset]"),
  recentMsg: $("[data-recent-msg]"),
  requestsBox: $("[data-requests-box]"),
  requestsTitle: $("[data-requests-title]"),
  requests: $("[data-requests]"),
  requestsMsg: $("[data-requests-msg]"),
  requestsReload: $("[data-requests-reload]"),
  statsBox: $("[data-stats-box]"),
  stats: $("[data-stats]"),
  statsMsg: $("[data-stats-msg]"),
  statsReload: $("[data-stats-reload]")
};

let venditore = null;      // { name } dalla tabella sellers
let fotoScelta = null;     // il File scelto, prima di rimpicciolirlo
let ricerca = "";          // il numero cercato; vuoto = gli ultimi 20

// ─── Messaggi ───────────────────────────────────────────────────────────────

function mostra(el, testo, tipo) {
  el.textContent = testo;
  el.hidden = !testo;
  el.classList.toggle("is-error", tipo === "errore");
  el.classList.toggle("is-ok", tipo === "ok");
}

// ─── Il catalogo nei menu ───────────────────────────────────────────────────

function titoloDi(tour) {
  return typeof tour.title === "string" ? tour.title : tour.title.it;
}

// Nel catalogo un testo e' un oggetto { it, en, es } oppure, quando e' uguale in
// tutte le lingue (un nome proprio: "Teide Light", "Grand Teide Luxury"), una
// stringa sola. Qui serve sempre l'italiano.
function italiano(campo) {
  return typeof campo === "string" ? campo : (campo && campo.it) || "";
}

// Le voci che il venditore puo' scegliere: quelle pubblicate e quelle solo
// per i venditori (i noleggi, `venditori: true` nel catalogo).
function nelModulo(t) {
  return t.published || t.venditori === true;
}

function schedaDa(id) {
  return ESPLORA_CATALOG.find(t => t.id === id) || null;
}

// "— scegli —", da non poter scegliere. E' anche la scelta di partenza
// (defaultSelected): senza, dopo un salvataggio il modulo ripulito tornerebbe
// sulla prima escursione dell'elenco, e salvarla per sbaglio sarebbe facile.
function segnaposto() {
  const o = new Option("— scegli —", "", true, true);
  o.disabled = true;
  return o;
}

function riempiEscursioni() {
  els.exc.append(segnaposto());

  // Divise per categoria, in ordine alfabetico dentro ognuna: sono 65, e in
  // un elenco unico si cerca male.
  CATEGORIES.forEach(cat => {
    const schede = ESPLORA_CATALOG
      .filter(t => nelModulo(t) && t.category === cat.id)
      .sort((a, b) => titoloDi(a).localeCompare(titoloDi(b)));
    if (!schede.length) return;
    const gruppo = document.createElement("optgroup");
    gruppo.label = cat.name.it;
    schede.forEach(t => gruppo.append(new Option(titoloDi(t), t.id)));
    els.exc.append(gruppo);
  });
  els.exc.append(new Option("Non è in catalogo (scrivilo nelle note)", ESCURSIONE_ALTRO));
}

// Scelta l'escursione: le sue varianti, se ne ha.
function aggiornaEscursione() {
  const tour = schedaDa(els.exc.value);
  const scelte = tour && tour.options && tour.options.choices;

  els.option.replaceChildren();
  els.optionWrap.hidden = !scelte;
  els.option.required = !!scelte;
  if (scelte) {
    els.optionLabel.textContent = italiano(tour.options.label) || "Variante";
    els.option.append(segnaposto());
    // Il valore salvato e' l'etichetta italiana: le varianti non hanno un id.
    scelte.forEach(c => els.option.append(new Option(italiano(c.label), italiano(c.label))));
  }

  menuCompagnie(els.company, els.companyWrap, tour, "");
  pagamentoDellaScheda(els.payment, tour, els.company.value);

  const tipi = tipiMezzo(tour);
  els.unitsWrap.hidden = !tipi.length;
  if (tipi.length) els.unitsLabel.textContent = `${italiano(tour.units.name)}: quanti per tipo`;
  caselleMezzi(els.units, tipi, "tUnit");
  aggiornaTransfer();
}

// ─── Transfer ───────────────────────────────────────────────────────────────
// Dove il cliente puo' scegliere il transfer (`transfer` nel catalogo, sulla
// scheda o sulla variante, e la variante vince, come transferDi() di
// escursioni.js, che questa pagina non carica), il ticket dice se l'ha preso:
// su alcune schede cambia il netto (Mokkai in condivisione; proprietario,
// 18 ottobre 2026). Si salva true o false; sulle altre schede la colonna resta vuota.

function transferOfferto(tour, etichetta) {
  if (!tour) return false;
  const scelte = (tour.options && tour.options.choices) || [];
  const scelta = scelte.find(c => italiano(c.label) === etichetta);
  return !!(scelta && Object.prototype.hasOwnProperty.call(scelta, "transfer")
    ? scelta.transfer : tour.transfer);
}

// "TRANSFER" scritto sul ticket, anche storto ("trasfer", "tranfer"): la
// lettura della foto spunta la casella da sola (proprietario, 18 ottobre 2026).
function transferNelTesto(testo) {
  return /tr[ae]n?s*f(?:[ea]r|\b)/i.test(testo || "");
}

function aggiornaTransfer() {
  if (!els.transferWrap) return;
  const offerto = transferOfferto(schedaDa(els.exc.value), els.option.value);
  els.transferWrap.hidden = !offerto;
  if (!offerto) els.transfer.checked = false;
}

// I parchi contano sempre come pagati con carta (`pagamento: "card"` nel
// catalogo, proprietario 9 ottobre 2026): il pagamento si sceglie da solo e
// l'altro non si puo' scegliere. Lo fa valere anche il database
// (supabase/modifiche/2026-10-09-solo-card.sql). Su alcune schede vale solo
// per una compagnia (`pagamentoCard`, Neptuno; 2 novembre 2026): allora conta
// anche la compagnia scelta, e si ricalcola quando cambia.
function pagamentoDellaScheda(select, tour, compagnia) {
  const fisso = tour && (tour.pagamento ||
    ((tour.pagamentoCard || []).includes(compagnia) ? "card" : null));
  Array.from(select.options).forEach(o => {
    if (o.value) o.disabled = !!fisso && o.value !== fisso;
  });
  if (fisso) select.value = fisso;
}

// ─── Compagnia ──────────────────────────────────────────────────────────────
// Le compagnie della scheda sono i suoi `nomi` nel catalogo. Il netto dipende
// anche da chi fa il giro, quindi il ticket lo dice. "Non scritta" quando sul
// ticket non c'e': il ticket resta senza netto, non ne prende uno a caso.

function menuCompagnie(select, wrap, tour, gia) {
  const nomi = (tour && tour.nomi) || [];
  select.replaceChildren(new Option("— non scritta —", ""));
  nomi.forEach(n => select.append(new Option(n, n)));
  // Un nome salvato che il catalogo non ha piu': resta, per non perderlo.
  if (gia && !nomi.includes(gia)) select.append(new Option(gia, gia));
  select.value = gia || "";
  wrap.hidden = !nomi.length && !gia;
}

// Una compagnia che fa una variante sola (`nomi` dentro la variante, nel
// catalogo): scelta lei, si sceglie anche la variante. Sul ticket di Andromeda
// c'e' scritto solo "Andromeda", non "gruppo piccolo". Solo se la variante e'
// ancora vuota: una scelta del venditore non si cambia.
function varianteDellaCompagnia() {
  const tour = schedaDa(els.exc.value);
  const scelte = (tour && tour.options && tour.options.choices) || [];
  if (!els.company.value || els.option.value) return;
  const nome = els.company.value.toLowerCase();
  const sua = scelte.find(c => (c.nomi || []).some(n => n.toLowerCase() === nome));
  if (sua) { els.option.value = italiano(sua.label); aggiornaTransfer(); }
}

// Il nome di compagnia che compare in un testo del ticket ("ANDROMEDA TOUR"
// → "Andromeda"), o "". Il piu' lungo vince: "Ultimate Buggies" prima di
// "Ultimate Buggy". Spazi e trattini non contano: "JET SKI ISLAND" e'
// "Jetski Island" (ticket 0993).
function compagniaNelTesto(tour, testo) {
  const soloLettere = x => (x || "").toLowerCase().replace(/[\s\-]+/g, "");
  const t = soloLettere(testo);
  return ((tour && tour.nomi) || [])
    .filter(n => t.includes(soloLettere(n)))
    .sort((a, b) => b.length - a.length)[0] || "";
}

// ─── Mezzi ──────────────────────────────────────────────────────────────────
// Sulle schede che vanno a mezzo (moto d'acqua, buggy, quad, Mustang) il ticket
// dice quanti mezzi e di che tipo: "2 doppie", "1 buggy da 4 posti". I tipi
// sono quelli del catalogo (units.types) e si salvano con la loro chiave:
// { singola: 2, doppia: 1 }. Servono al netto, quando e' a mezzo.

function tipiMezzo(tour) {
  return (tour && tour.units && tour.units.types) || [];
}

// Una casella per tipo dentro `contenitore`, con i valori di `gia`.
function caselleMezzi(contenitore, tipi, prefisso, gia) {
  contenitore.replaceChildren();
  contenitore.classList.toggle("vend-row-3", tipi.length > 2);
  tipi.forEach(t => {
    const box = document.createElement("div");
    const label = document.createElement("label");
    label.htmlFor = prefisso + t.key;
    label.textContent = italiano(t.name);
    const input = document.createElement("input");
    Object.assign(input, {
      id: prefisso + t.key, name: "unit_" + t.key, type: "number",
      inputMode: "numeric", min: "0", max: "99",
      value: String((gia && gia[t.key]) || 0)
    });
    box.append(label, input);
    contenitore.append(box);
  });
}

// Dalle caselle all'oggetto da salvare; null se non c'e' nessun mezzo.
function mezziDa(form, tipi) {
  const m = {};
  tipi.forEach(t => {
    const n = parseInt(form.elements["unit_" + t.key].value, 10);
    if (n > 0) m[t.key] = Math.min(n, 99);
  });
  return Object.keys(m).length ? m : null;
}

// "Doppia × 2 · Singola × 1", per l'elenco dei ticket.
function testoMezzi(tour, mezzi) {
  if (!mezzi) return "";
  return Object.entries(mezzi).map(([k, n]) => {
    const tipo = tipiMezzo(tour).find(t => t.key === k);
    return `${tipo ? italiano(tipo.name) : k} × ${n}`;
  }).join(" · ");
}

// ─── Paesi e telefono ───────────────────────────────────────────────────────

function riempiPaesi() {
  els.nation.append(new Option("— non scritta —", ""));
  PAESI.forEach(p => els.nation.append(new Option(p.name, p.code)));
  els.nation.append(new Option("Altro", "XX"));

  PAESI.forEach(p => els.prefix.append(new Option(`${p.code} +${p.prefix}`, p.prefix)));
  els.prefix.append(new Option("Altro: scrivi +…", ""));
  els.prefix.value = "34";
}

// Il numero scritto nel modulo, come va salvato (o null).
function telefonoDelModulo() {
  return telefonoE164(els.prefix.value, els.phone.value);
}

function aggiornaTelefono() {
  const numero = telefonoDelModulo();
  els.phoneOut.textContent = numero
    ? `Si salva come ${numero}`
    : (els.phone.value.trim() ? "Numero non valido: controlla prefisso e cifre" : "");
  els.phoneOut.classList.toggle("is-error", !numero && !!els.phone.value.trim());
  // Ogni volta che il numero cambia, la conferma va ridata.
  els.phoneOk.checked = false;
}

// ─── Soldi ──────────────────────────────────────────────────────────────────

function numero(input) {
  if (input.value === "") return null;
  const n = Number(input.value);
  return Number.isFinite(n) ? n : null;
}

let restoScrittoAMano = false;

function aggiornaSoldi(event) {
  if (event && event.target === els.rest) restoScrittoAMano = els.rest.value !== "";

  const totale = numero(els.total);
  const acconto = numero(els.deposit);

  // Il resto si calcola da solo finche' il venditore non lo scrive lui.
  if (!restoScrittoAMano) {
    els.rest.value = totale !== null && acconto !== null && totale >= acconto
      ? (Math.round((totale - acconto) * 100) / 100).toString()
      : "";
  }

  const resto = numero(els.rest);
  const tornano = totale === null || acconto === null || resto === null
    || Math.round(totale * 100) === Math.round(acconto * 100) + Math.round(resto * 100);
  mostra(els.moneyWarn, tornano ? "" : "Attenzione: total ≠ deposit + to pay. Controlla il ticket.");

  els.moneyInfo.textContent = pagatoTutto()
    ? `Pagato tutto: ${totale} €, niente da pagare dopo.`
    : "Deposit e To pay sbarrati sul ticket: lasciali vuoti, vuol dire pagato tutto.";
  els.moneyInfo.classList.toggle("is-ok", pagatoTutto());
}

// Sul ticket, Deposit e To pay sbarrati con "/" vogliono dire che il cliente ha
// pagato tutto il Total (proprietario, 29 settembre 2026). Nel modulo: Total
// scritto, gli altri due vuoti. Si salva rest_to_pay = 0.
function pagatoTutto() {
  return numero(els.total) !== null && numero(els.deposit) === null && numero(els.rest) === null;
}

// ─── Foto ───────────────────────────────────────────────────────────────────

// La foto arriva da uno dei due pulsanti (Scatta o Galleria); senza argomento
// si toglie (modulo ripulito).
function sceltaFoto(file) {
  fotoScelta = file || null;
  if (els.preview.src) URL.revokeObjectURL(els.preview.src);
  els.preview.hidden = !fotoScelta;
  if (fotoScelta) els.preview.src = URL.createObjectURL(fotoScelta);
}

// Rimpicciolisce la foto prima di mandarla: da 5-10 MB a qualche centinaio di
// KB. 1600 px sul lato lungo bastano a leggere la scrittura a mano, e lo
// spazio gratuito di Supabase (1 GB) dura dieci volte di piu'.
function rimpicciolisci(file) {
  const LATO = 1600;
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const scala = Math.min(1, LATO / Math.max(img.naturalWidth, img.naturalHeight));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.naturalWidth * scala);
      canvas.height = Math.round(img.naturalHeight * scala);
      canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      canvas.toBlob(b => b ? resolve(b) : reject(new Error("foto")), "image/jpeg", 0.72);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("foto")); };
    img.src = url;
  });
}

// ─── La foto compila il modulo ──────────────────────────────────────────────
// Scelta la foto, la funzione leggi-ticket (supabase/functions/) la fa leggere
// a Claude e restituisce i campi. Qui si mettono nel modulo; salvare resta del
// venditore, dopo averli guardati. La casella "Ho ricontrollato il numero" NON
// si spunta mai da sola: il telefono e' la chiave del cliente.
//
// I campi scritti a mano mentre la lettura era in corso non si toccano: vince
// il venditore.

let lettura = 0;           // numero dell'ultima lettura: le risposte vecchie si buttano

// Il catalogo come lo vuole la funzione: id, titolo, varianti. Sempre nello
// stesso ordine e con gli stessi testi: cosi' Anthropic lo tiene in cache.
function catalogoPerLettura() {
  return ESPLORA_CATALOG.filter(nelModulo).map(t => {
    // I `nomi` (la compagnia, come la scrivono i venditori) vanno attaccati
    // al titolo: la funzione sul server mette nel prompt solo id, titolo e
    // varianti, e cosi' non c'e' da ridistribuirla.
    const nomi = t.nomi && t.nomi.length ? ` (sul ticket anche: ${t.nomi.join(", ")})` : "";
    // Sei barche stanno due volte, col titolo uguale: il giro condiviso e il
    // charter privato (tour-privati). Senza questo segno la lettura della foto
    // non avrebbe niente per sceglierne una.
    const privato = t.category === "tour-privati" ? " [tour privato]" : "";
    const scheda = { id: t.id, title: titoloDi(t) + privato + nomi };
    const scelte = t.options && t.options.choices;
    if (scelte) scheda.options = scelte.map(c => italiano(c.label));
    // Le schede a mezzo dicono anche i tipi, con la chiave che salva il modulo:
    // la lettura risponde { doppia: 2 } e le caselle si riempiono da sole.
    if (tipiMezzo(t).length) {
      scheda.units = tipiMezzo(t).map(u => ({ key: u.key, name: `${italiano(t.units.name)} ${italiano(u.name)}` }));
    }
    return scheda;
  });
}

function inBase64(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1]);
    r.onerror = () => reject(new Error("foto"));
    r.readAsDataURL(blob);
  });
}

function oggiISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function mostraLettura(testo, tipo) {
  mostra(els.aiMsg, testo, tipo);
  els.aiMsg.classList.toggle("is-busy", tipo === "attesa");
}

function togliDubbi() {
  els.form.querySelectorAll(".vend-dubbio").forEach(el => el.classList.remove("vend-dubbio"));
}

async function leggiDallaFoto() {
  if (!fotoScelta) return;
  const mia = ++lettura;
  togliDubbi();
  // Com'era il modulo al momento dello scatto: un campo diverso, alla risposta,
  // vuol dire che il venditore l'ha scritto lui intanto.
  const prima = {};
  Array.from(els.form.elements).forEach(el => { if (el.name) prima[el.name] = el.value; });

  mostraLettura("Leggo il ticket… (una decina di secondi)", "attesa");
  try {
    const image = await inBase64(await rimpicciolisci(fotoScelta));
    const { data, error } = await sb.functions.invoke("leggi-ticket", {
      body: { image, catalogo: catalogoPerLettura(), oggi: oggiISO() }
    });
    if (mia !== lettura) return;          // intanto e' arrivata un'altra foto
    if (error) {
      let motivo = "";
      try { motivo = (await error.context.json()).errore || ""; } catch (e) { /* niente */ }
      mostraLettura(`Non sono riuscito a leggere la foto${motivo ? ": " + motivo : "."} Compila a mano.`, "errore");
      return;
    }
    riempiDaLettura(data.campi, prima);
  } catch (err) {
    console.error(err);
    if (mia === lettura) mostraLettura("Non sono riuscito a leggere la foto. Compila a mano.", "errore");
  }
}

function riempiDaLettura(c, prima) {
  const dubbi = new Set(c.dubbi || []);
  const nonLetti = [];

  // Mette un valore in un campo, se la lettura l'ha trovato e il venditore
  // intanto non ci ha scritto.
  function metti(nome, valore, etichetta) {
    const el = els.form.elements[nome];
    if (valore === null || valore === undefined || valore === "") {
      if (etichetta) nonLetti.push(etichetta);
      return false;
    }
    if (el.value !== prima[nome]) return false;
    el.value = String(valore);
    if (dubbi.has(nome)) el.classList.add("vend-dubbio");
    return true;
  }

  metti("ticket_number", c.ticket_number, "ticket number");
  metti("reference", c.reference);

  if (c.excursion_id && els.exc.value === prima.excursion_id) {
    els.exc.value = c.excursion_id;
    aggiornaEscursione();
    if (c.option_label) els.option.value = c.option_label;
    const chi = compagniaNelTesto(schedaDa(c.excursion_id), [c.excursion_text, c.notes].join(" "));
    if (chi) {
      els.company.value = chi;
      varianteDellaCompagnia();
      pagamentoDellaScheda(els.payment, schedaDa(c.excursion_id), chi);
    }
    aggiornaTransfer();
    if (els.transferWrap && !els.transferWrap.hidden
        && transferNelTesto([c.excursion_text, c.meeting_point, c.hotel, c.notes].join(" "))) {
      els.transfer.checked = true;
    }
    if (dubbi.has("excursion_id")) els.exc.classList.add("vend-dubbio");
  } else if (!c.excursion_id) {
    nonLetti.push(c.excursion_text ? `escursione (sul ticket: "${c.excursion_text}")` : "escursione");
  }

  // I mezzi, nelle caselle che aggiornaEscursione() ha appena creato. Solo dove
  // il venditore non ha gia' scritto un numero; la funzione sul server manda
  // solo tipi della scheda, da 1 a 99.
  const tipi = tipiMezzo(schedaDa(els.exc.value));
  if (tipi.length) {
    let letti = 0;
    if (c.units && typeof c.units === "object") {
      tipi.forEach(t => {
        const el = els.form.elements["unit_" + t.key];
        const n = c.units[t.key];
        if (!el || !(n > 0) || (el.value !== "" && el.value !== "0")) return;
        el.value = String(Math.min(n, 99));
        if (dubbi.has("units")) el.classList.add("vend-dubbio");
        letti++;
      });
    }
    if (!letti && !mezziDa(els.form, tipi)) nonLetti.push("mezzi");
  }

  metti("meeting_point", c.meeting_point);
  metti("date", /^\d{4}-\d{2}-\d{2}$/.test(c.date || "") ? c.date : null, "data");
  metti("time", /^\d{2}:\d{2}$/.test(c.time || "") ? c.time : null, "ora");
  metti("hotel", c.hotel);

  // Nazionalita': solo se e' nel menu. Si porta dietro il prefisso, come a mano.
  if (c.nationality && Array.from(els.nation.options).some(o => o.value === c.nationality)
      && els.nation.value === prima.nationality) {
    els.nation.value = c.nationality;
    els.nation.dispatchEvent(new Event("change"));
  }
  if (metti("phone", c.phone, "telefono")) aggiornaTelefono();

  metti("adults", c.adults);
  metti("kids", c.kids);
  metti("babies", c.babies);

  if (metti("total", c.total, "total")) {
    if (c.paid_in_full) {
      // Deposit e To pay sbarrati: vuoti, e il modulo scrive "Pagato tutto".
      els.deposit.value = "";
      els.rest.value = "";
      restoScrittoAMano = false;
    } else {
      metti("deposit", c.deposit);
      if (metti("rest_to_pay", c.rest_to_pay)) restoScrittoAMano = true;
    }
    aggiornaSoldi();
  }

  metti("seller", c.seller);
  metti("notes", c.notes);

  let testo = "Letto. Controlla ogni campo con il ticket prima di salvare.";
  if (dubbi.size) testo += " In giallo quelli incerti.";
  if (nonLetti.length) testo += ` Da scrivere a mano: ${nonLetti.join(", ")}.`;
  mostraLettura(testo, "ok");
}

// ─── Salvataggio ────────────────────────────────────────────────────────────

function valoreOVuoto(nome) {
  const v = els.form.elements[nome].value.trim();
  return v === "" ? null : v;
}

function intero(nome) {
  const v = els.form.elements[nome].value;
  return v === "" ? null : Math.max(0, parseInt(v, 10) || 0);
}

// I controlli prima di salvare. Restituisce il messaggio da mostrare, o "".
function cosaManca(riga) {
  if (!riga.ticket_number) return "Manca il ticket number.";
  if (!riga.excursion_id) return "Scegli l'escursione.";
  if (els.option.required && !riga.option_label) return `Scegli: ${els.optionLabel.textContent}.`;
  const tour = schedaDa(riga.excursion_id);
  if (tipiMezzo(tour).length && !riga.units) return `Scrivi quanti mezzi (${italiano(tour.units.name)}).`;
  if (riga.excursion_id === ESCURSIONE_ALTRO && !riga.notes) return "Escursione fuori catalogo: scrivi quale nelle note.";
  if (!riga.date) return "Manca la data.";
  if (!riga.payment_method) return "Scegli il pagamento: card o cash.";
  if (!riga.phone) return "Il telefono non è valido.";
  if (!els.phoneOk.checked) return "Ricontrolla il telefono con il ticket e spunta la casella.";
  return "";
}

async function salva(event) {
  event.preventDefault();
  mostra(els.msg, "");

  const riga = {
    ticket_number: valoreOVuoto("ticket_number"),
    status: "confirmed",
    source: "strada",
    excursion_id: els.exc.value || null,
    option_label: els.optionWrap.hidden ? null : (els.option.value || null),
    date: valoreOVuoto("date"),
    time: valoreOVuoto("time"),
    meeting_point: valoreOVuoto("meeting_point"),
    hotel: valoreOVuoto("hotel"),
    nationality: els.nation.value || null,
    phone: telefonoDelModulo(),
    adults: intero("adults"),
    kids: intero("kids"),
    babies: intero("babies"),
    total: numero(els.total),
    deposit: numero(els.deposit),
    rest_to_pay: pagatoTutto() ? 0 : numero(els.rest),
    payment_method: els.payment.value || null,
    reference: valoreOVuoto("reference"),
    seller: valoreOVuoto("seller") || venditore.name,
    notes: valoreOVuoto("notes"),
    confirmed_at: new Date().toISOString()
  };

  // Solo dove c'e' il menu: le altre schede non mandano nemmeno la colonna.
  if (!els.companyWrap.hidden) riga.company = els.company.value || null;
  // Solo sulle schede a mezzo: le altre non mandano nemmeno la colonna.
  if (!els.unitsWrap.hidden) riga.units = mezziDa(els.form, tipiMezzo(schedaDa(els.exc.value)));
  // Solo dove il transfer si puo' scegliere.
  if (els.transferWrap && !els.transferWrap.hidden) riga.transfer = els.transfer.checked;

  const manca = cosaManca(riga);
  if (manca) { mostra(els.msg, manca, "errore"); return; }

  els.save.disabled = true;
  els.save.textContent = "Salvo…";
  try {
    // Prima si guarda se il ticket c'e' gia': cosi' non si carica una foto
    // per niente. Il database lo rifiuterebbe comunque (ticket_number e' unico).
    const { data: esiste, error: errCerca } = await sb
      .from("bookings").select("id").eq("ticket_number", riga.ticket_number).limit(1);
    if (errCerca) throw errCerca;
    if (esiste.length) {
      mostra(els.msg, `Il ticket ${riga.ticket_number} è già stato inserito.`, "errore");
      return;
    }

    if (fotoScelta) {
      const blob = await rimpicciolisci(fotoScelta);
      const percorso = `${riga.ticket_number.replace(/[^\w-]/g, "_")}-${Date.now()}.jpg`;
      const { error: errFoto } = await sb.storage
        .from("ticket-foto").upload(percorso, blob, { contentType: "image/jpeg" });
      if (errFoto) throw errFoto;
      riga.photo_path = percorso;
    }

    const { error } = await sb.from("bookings").insert(riga);
    if (error) {
      if (error.code === "23505") {
        mostra(els.msg, `Il ticket ${riga.ticket_number} è già stato inserito.`, "errore");
        return;
      }
      throw error;
    }

    mostra(els.msg, `Ticket ${riga.ticket_number} salvato.`, "ok");
    // l'avviso "ticket nuovo" all'ufficio parte subito, senza aspettare l'orologio
    mandaAvvisi();
    pulisciModulo();
    caricaUltimi();
  } catch (err) {
    console.error(err);
    mostra(els.msg, "Non sono riuscito a salvare. Controlla la connessione e riprova: il modulo è rimasto com'era.", "errore");
  } finally {
    els.save.disabled = false;
    els.save.textContent = "Salva ticket";
  }
}

// Dopo il salvataggio: modulo vuoto per il ticket successivo. Il prefisso
// resta quello di prima: spesso i clienti di fila vengono dallo stesso paese.
function pulisciModulo() {
  const prefisso = els.prefix.value;
  els.form.reset();
  els.prefix.value = prefisso;
  fotoScelta = null;
  sceltaFoto();
  aggiornaEscursione();
  restoScrittoAMano = false;
  aggiornaSoldi();
  els.seller.value = venditore.name;
  els.phoneOut.textContent = "";
  lettura++;                 // una lettura ancora in corso non riempie il modulo nuovo
  togliDubbi();
  mostraLettura("");
}

// ─── Ultimi inseriti ────────────────────────────────────────────────────────

// Gli annullati in fondo, in un riquadro chiuso "Annullate (N)" (proprietario,
// 18 ottobre 2026): non ingombrano, ma restano a un tocco per "Ripristina
// ticket" o per confermare una richiesta annullata per sbaglio. Ritorna
// l'elenco dentro il riquadro, dove vanno le righe annullate.
function riquadroAnnullati(lista, quante, parola) {
  const li = document.createElement("li");
  li.className = "vend-annullati";
  const apri = document.createElement("details");
  const titolo = document.createElement("summary");
  titolo.textContent = `${parola} (${quante})`;
  const dentro = document.createElement("ul");
  dentro.className = "vend-list";
  apri.append(titolo, dentro);
  li.append(apri);
  lista.append(li);
  return dentro;
}

function dataBreve(iso) {
  if (!iso) return "";
  const [a, m, g] = iso.split("-");
  return `${g}/${m}/${a}`;
}

async function caricaUltimi() {
  let domanda = sb
    .from("bookings")
    .select("id, ticket_number, reference, excursion_id, option_label, company, transfer, date, time, phone, adults, kids, babies, units, total, deposit, rest_to_pay, payment_method, seller, photo_path, status, source, request_code")
    // Le richieste da WhatsApp hanno il loro elenco, sopra; quando l'ufficio le
    // conferma col numero del ticket diventano ticket e passano qui.
    .or("source.neq.whatsapp,ticket_number.not.is.null");
  domanda = ricerca
    ? domanda.eq("ticket_number", ricerca)
    : domanda.order("created_at", { ascending: false }).limit(20);
  const { data, error } = await domanda;

  els.recentTitle.textContent = ricerca ? `Ticket ${ricerca}` : "Ultimi inseriti";
  els.searchReset.hidden = !ricerca;
  els.recent.replaceChildren();
  if (error) {
    els.recent.append(Object.assign(document.createElement("li"), { textContent: "Elenco non disponibile." }));
    return;
  }
  if (!data.length) {
    els.recent.append(Object.assign(document.createElement("li"), {
      textContent: ricerca ? `Nessun ticket con il numero ${ricerca}.` : "Ancora nessun ticket."
    }));
    return;
  }

  // gli annullati in fondo, chiusi (riquadroAnnullati)
  const annullato = b => b.status === "cancelled";
  const quanti = data.filter(annullato).length;
  let inFondo = null;
  data.filter(b => !annullato(b)).concat(data.filter(annullato)).forEach(b => {
    const li = document.createElement("li");
    li.classList.toggle("is-cancelled", annullato(b));
    const tour = schedaDa(b.excursion_id);
    const nome = tour ? titoloDi(tour) : "Fuori catalogo";
    const persone = [b.adults, b.kids, b.babies].map(n => n || 0).join("+");

    const testo = document.createElement("div");
    const titolo = document.createElement("strong");
    titolo.textContent = `#${b.ticket_number} · ${nome}${b.option_label ? " · " + b.option_label : ""}${b.company ? " · " + b.company : ""}`;
    const sotto = document.createElement("span");
    const soldi = b.rest_to_pay === null ? "" : (Number(b.rest_to_pay) === 0 ? " · pagato" : ` · resto ${b.rest_to_pay} €`);
    // Un ticket nato da una richiesta WhatsApp non ha venditore e a volte
    // nemmeno telefono: si dice da dove viene, col codice della richiesta.
    const parti = [
      `${dataBreve(b.date)}${b.time ? " " + b.time.slice(0, 5) : ""}`,
      persone + soldi,
      b.payment_method,
      testoMezzi(tour, b.units),
      b.transfer ? "transfer" : "",
      b.phone,
      b.source === "whatsapp" ? `WhatsApp ${b.request_code || ""}`.trim() : b.seller,
      b.reference ? "REF " + b.reference : ""
    ];
    sotto.textContent = parti.filter(Boolean).join(" · ");
    testo.append(titolo, sotto);
    // L'etichetta sta fuori dal titolo barrato: barrata anche lei sembrerebbe
    // un annullamento tolto.
    if (b.status === "cancelled") {
      testo.prepend(Object.assign(document.createElement("span"), { className: "vend-annullato", textContent: "Annullato" }));
    }
    li.append(testo);

    const bottoni = document.createElement("div");
    bottoni.className = "vend-list-btns";
    if (b.photo_path) {
      const bottone = document.createElement("button");
      bottone.type = "button";
      bottone.className = "btn btn-soft";
      bottone.textContent = "Foto";
      bottone.addEventListener("click", () => apriFoto(b.photo_path));
      bottoni.append(bottone);
    }
    const modifica = document.createElement("button");
    modifica.type = "button";
    modifica.className = "btn btn-soft";
    modifica.textContent = "Modifica";
    modifica.addEventListener("click", () => apriModifica(li, b));
    bottoni.append(modifica);
    li.append(bottoni);
    if (annullato(b) && !ricerca) {
      inFondo = inFondo || riquadroAnnullati(els.recent, quanti, "Annullati");
      inFondo.append(li);
    } else {
      els.recent.append(li);
    }
  });
}

function cerca(event) {
  event.preventDefault();
  mostra(els.recentMsg, "");
  ricerca = els.searchForm.elements.number.value.trim();
  caricaUltimi();
}

function tornaAgliUltimi() {
  mostra(els.recentMsg, "");
  els.searchForm.reset();
  ricerca = "";
  caricaUltimi();
}

// ─── Modifica: data, ora, persone, compagnia, mezzi, soldi e pagamento ──────
// Quando un'escursione viene rinviata (proprietario, 29 settembre 2026). Se
// cambiano le persone cambia anche il prezzo, quindi ci sono anche Total,
// Deposit e To pay, con le stesse regole del ticket nuovo. Il resto del
// ticket non si tocca da qui. Il cliente vede la data nuova la
// prossima volta che apre la sua pagina, senza scritte "rinviata": lo avverte
// l'ufficio su WhatsApp.

function apriModifica(li, b) {
  mostra(els.recentMsg, "");
  if (li.querySelector(".vend-edit")) return;   // gia' aperto

  const form = document.createElement("form");
  form.className = "vend-form vend-edit";
  form.noValidate = true;
  const id = "e" + b.id.slice(0, 8);
  form.innerHTML = `
    <div class="vend-row">
      <div>
        <label for="${id}Date">Data</label>
        <input id="${id}Date" name="date" type="date" required />
      </div>
      <div>
        <label for="${id}Time">Ora ritrovo</label>
        <input id="${id}Time" name="time" type="time" />
      </div>
    </div>
    <div class="vend-row vend-row-3">
      <div>
        <label for="${id}Adults">Adulti</label>
        <input id="${id}Adults" name="adults" type="number" inputmode="numeric" min="0" max="99" />
      </div>
      <div>
        <label for="${id}Kids">Bambini</label>
        <input id="${id}Kids" name="kids" type="number" inputmode="numeric" min="0" max="99" />
      </div>
      <div>
        <label for="${id}Babies">Neonati</label>
        <input id="${id}Babies" name="babies" type="number" inputmode="numeric" min="0" max="99" />
      </div>
    </div>
    <div data-edit-company hidden>
      <label for="${id}Company">Compagnia</label>
      <select id="${id}Company" name="company"></select>
    </div>
    <fieldset class="vend-units" data-edit-units hidden>
      <legend></legend>
      <div class="vend-row"></div>
    </fieldset>
    <label class="vend-check" data-edit-transfer hidden>
      <input type="checkbox" name="transfer" />
      <span>Con transfer (ritiro in hotel)</span>
    </label>
    <div class="vend-row vend-row-3">
      <div>
        <label for="${id}Total">Total €</label>
        <input id="${id}Total" name="total" type="number" inputmode="decimal" min="0" step="0.01" />
      </div>
      <div>
        <label for="${id}Deposit">Deposit €</label>
        <input id="${id}Deposit" name="deposit" type="number" inputmode="decimal" min="0" step="0.01" />
      </div>
      <div>
        <label for="${id}Rest">To pay €</label>
        <input id="${id}Rest" name="rest_to_pay" type="number" inputmode="decimal" min="0" step="0.01" />
      </div>
    </div>
    <label for="${id}Payment">Pagamento</label>
    <select id="${id}Payment" name="payment_method">
      <option value="">— non scritto —</option>
      <option value="card">Card</option>
      <option value="cash">Cash</option>
    </select>
    <p class="vend-warn" data-edit-warn hidden></p>
    <small class="vend-hint" data-edit-info></small>
    <small class="vend-hint">Se cambiano le persone, ricontrolla il prezzo. Avvisa il cliente su WhatsApp.</small>
    <p class="vend-msg" role="alert" hidden></p>
    <div class="vend-row">
      <button class="btn btn-soft" type="button" data-edit-cancel>Chiudi</button>
      <button class="btn btn-primary" type="submit">Salva</button>
    </div>
    <button class="btn btn-soft btn-block vend-stato-btn" type="button" data-edit-status></button>`;

  // I valori si mettono qui e non nell'HTML sopra: nessun testo del database
  // passa da innerHTML.
  const f = form.elements;
  f.date.value = b.date || "";
  f.time.value = b.time ? b.time.slice(0, 5) : "";
  f.adults.value = b.adults ?? "";
  f.kids.value = b.kids ?? "";
  f.babies.value = b.babies ?? "";
  const tour = schedaDa(b.excursion_id);
  menuCompagnie(f.company, form.querySelector("[data-edit-company]"), tour, b.company);
  const tipi = tipiMezzo(tour);
  if (tipi.length) {
    const box = form.querySelector("[data-edit-units]");
    box.hidden = false;
    box.querySelector("legend").textContent = `${italiano(tour.units.name)}: quanti per tipo`;
    caselleMezzi(box.querySelector(".vend-row"), tipi, id + "Unit", b.units);
  }
  form.querySelector("[data-edit-transfer]").hidden = !transferOfferto(tour, b.option_label);
  f.transfer.checked = !!b.transfer;
  f.total.value = b.total ?? "";
  f.deposit.value = b.deposit ?? "";
  f.payment_method.value = b.payment_method || "";
  pagamentoDellaScheda(f.payment_method, tour, f.company.value);
  f.company.onchange = () => pagamentoDellaScheda(f.payment_method, tour, f.company.value);
  // "Pagato tutto" si salva come rest_to_pay 0 senza deposit: nel modulo torna
  // com'era stato scritto, con To pay vuoto.
  const pagatoPrima = b.deposit === null && Number(b.rest_to_pay) === 0;
  f.rest_to_pay.value = pagatoPrima ? "" : (b.rest_to_pay ?? "");

  // Come aggiornaSoldi() del ticket nuovo: To pay si calcola da solo finche'
  // non lo scrive il venditore, e si avvisa se i tre numeri non tornano.
  // Aprendo il modulo il To pay che c'e' vale come "scritto": si ricalcola
  // solo quando si tocca Total o Deposit.
  let restoAMano = f.rest_to_pay.value !== "";
  const warn = form.querySelector("[data-edit-warn]");
  const info = form.querySelector("[data-edit-info]");
  const soldi = event => {
    if (event) restoAMano = event.target === f.rest_to_pay && f.rest_to_pay.value !== "";
    const totale = numero(f.total);
    const acconto = numero(f.deposit);
    if (!restoAMano) {
      f.rest_to_pay.value = totale !== null && acconto !== null && totale >= acconto
        ? (Math.round((totale - acconto) * 100) / 100).toString()
        : "";
    }
    const resto = numero(f.rest_to_pay);
    const tornano = totale === null || acconto === null || resto === null
      || Math.round(totale * 100) === Math.round(acconto * 100) + Math.round(resto * 100);
    mostra(warn, tornano ? "" : "Attenzione: total ≠ deposit + to pay.");
    const pagato = totale !== null && acconto === null && resto === null;
    info.textContent = pagato
      ? `Pagato tutto: ${totale} €, niente da pagare dopo.`
      : "Deposit e To pay vuoti vogliono dire pagato tutto.";
    info.classList.toggle("is-ok", pagato);
  };
  [f.total, f.deposit, f.rest_to_pay].forEach(i => i.addEventListener("input", soldi));
  soldi();

  form.querySelector("[data-edit-cancel]").addEventListener("click", () => form.remove());
  // Annulla / Ripristina: un ticket non si cancella mai, si annulla (schema.sql).
  const statoBtn = form.querySelector("[data-edit-status]");
  const annullato = b.status === "cancelled";
  statoBtn.textContent = annullato ? "Ripristina ticket" : "Annulla ticket";
  statoBtn.classList.toggle("is-danger", !annullato);
  statoBtn.addEventListener("click", () => cambiaStatoTicket(b, form, annullato ? "confirmed" : "cancelled"));
  form.addEventListener("submit", event => salvaModifica(event, form, b));
  li.append(form);
  f.date.focus();
}

async function salvaModifica(event, form, b) {
  event.preventDefault();
  const f = form.elements;
  const msg = form.querySelector(".vend-msg");
  const bottone = form.querySelector('[type="submit"]');
  const intero = input => input.value === "" ? null : Math.max(0, parseInt(input.value, 10) || 0);

  const nuovo = {
    date: f.date.value || null,
    time: f.time.value || null,
    adults: intero(f.adults),
    kids: intero(f.kids),
    babies: intero(f.babies),
    total: numero(f.total),
    deposit: numero(f.deposit),
    rest_to_pay: numero(f.rest_to_pay),
    payment_method: f.payment_method.value || null
  };
  const tipi = tipiMezzo(schedaDa(b.excursion_id));
  if (tipi.length) nuovo.units = mezziDa(form, tipi);
  if (!form.querySelector("[data-edit-company]").hidden) nuovo.company = f.company.value || null;
  if (!form.querySelector("[data-edit-transfer]").hidden) nuovo.transfer = f.transfer.checked;
  // Stessa regola del ticket nuovo: Total scritto e gli altri due vuoti vuol
  // dire pagato tutto, e si salva rest_to_pay = 0.
  if (nuovo.total !== null && nuovo.deposit === null && nuovo.rest_to_pay === null) nuovo.rest_to_pay = 0;
  if (!nuovo.date) { mostra(msg, "Manca la data.", "errore"); return; }
  if (tipi.length && !nuovo.units) { mostra(msg, "Scrivi quanti mezzi.", "errore"); return; }

  bottone.disabled = true;
  bottone.textContent = "Salvo…";
  try {
    // .select() dopo l'update: se le regole del database non lasciano passare
    // la modifica non c'e' errore, torna solo zero righe.
    const { data, error } = await sb.from("bookings").update(nuovo).eq("id", b.id).select("id");
    if (error || !data || !data.length) throw error || new Error("nessuna riga");
    await caricaUltimi();
    mostra(els.recentMsg, `Ticket ${b.ticket_number} modificato.`, "ok");
  } catch (err) {
    console.error(err);
    mostra(msg, "Non sono riuscito a salvare. Controlla la connessione e riprova.", "errore");
    bottone.disabled = false;
    bottone.textContent = "Salva";
  }
}

// Annullare un ticket (il cliente ha disdetto, o e' stato inserito per sbaglio)
// o rimetterlo com'era. Non si cancella: annullato, il cliente non lo vede piu'
// nella sua pagina, e nel foglio Google resta barrato e fuori dai totali.
// Ripristinato torna confermato, e il database controlla che abbia ancora
// numero, telefono, escursione e data (confermato_completo in schema.sql).
async function cambiaStatoTicket(b, form, stato) {
  const msg = form.querySelector(".vend-msg");
  const domanda = stato === "cancelled"
    ? `Annullare il ticket ${b.ticket_number}?\n\nIl cliente non lo vedrà più e non conta nei totali. Si può ripristinare.`
    : `Ripristinare il ticket ${b.ticket_number}?\n\nTorna confermato e il cliente lo vede di nuovo.`;
  if (!confirm(domanda)) return;
  const bottone = form.querySelector("[data-edit-status]");
  bottone.disabled = true;
  try {
    const { data, error } = await sb.from("bookings").update({ status: stato }).eq("id", b.id).select("id");
    if (error && error.code === "23514") {
      mostra(msg, "Non si può ripristinare: al ticket manca il numero, il telefono, l'escursione o la data. Scrivili con Salva, poi riprova.", "errore");
      bottone.disabled = false;
      return;
    }
    if (error || !data || !data.length) throw error || new Error("nessuna riga");
    // un ticket nato da una richiesta WhatsApp, annullato dagli "Ultimi inseriti"
    if (b.source === "whatsapp") mandaAvvisi();
    await caricaUltimi();
    mostra(els.recentMsg, `Ticket ${b.ticket_number} ${stato === "cancelled" ? "annullato" : "ripristinato"}.`, "ok");
  } catch (err) {
    console.error(err);
    mostra(msg, "Non sono riuscito a salvare. Controlla la connessione e riprova.", "errore");
    bottone.disabled = false;
  }
}

// Lo spazio delle foto e' privato: per guardarne una si chiede un link che
// vale un minuto.
async function apriFoto(percorso) {
  const finestra = window.open("", "_blank");
  const { data, error } = await sb.storage.from("ticket-foto").createSignedUrl(percorso, 60);
  if (error || !data) {
    if (finestra) finestra.close();
    alert("Foto non disponibile.");
    return;
  }
  if (finestra) finestra.location = data.signedUrl;
  else window.location = data.signedUrl;
}

// ─── Richieste da WhatsApp ──────────────────────────────────────────────────
// Il cliente senza ticket di carta manda la lista su WhatsApp e le stesse
// escursioni arrivano qui come "da confermare" (supabase/modifiche/
// 2026-09-30-richieste-whatsapp.sql). Una riga per escursione: un messaggio
// con tre escursioni sono tre righe con lo stesso codice.
// Si vedono quelle di oggi in poi: prima le da confermare, poi le altre.
// Confermata col numero del ticket, una richiesta e' un ticket: esce da qui e
// va in "Ultimi inseriti" (proprietario, 2 ottobre 2026).

const STATO_RICHIESTA = { pending: "Da confermare", confirmed: "Confermata", cancelled: "Annullata" };

async function caricaRichieste() {
  const { data, error } = await sb
    .from("bookings")
    .select("id, request_code, status, excursion_id, option_label, transfer, date, time, wanted_time, meeting_point, adults, kids, babies, created_at, customer_name, hotel, pickup_point, pickup_time, request_message, phone, payment_link, payment_amount, payment_total, payment_sent_at")
    .eq("source", "whatsapp")
    .is("ticket_number", null)
    .gte("date", oggiISO())
    .order("created_at", { ascending: false })
    .limit(100);

  els.requests.replaceChildren();
  // Una riga sola al posto dell'elenco: vuoto o non arrivato. L'errore si
  // scrive com'e': "column bookings.request_code does not exist" vuol dire
  // che il file SQL delle richieste non e' stato lanciato.
  const riga = testo => els.requests.append(
    Object.assign(document.createElement("li"), { className: "vend-req-vuoto", textContent: testo }));
  if (error) {
    els.requestsTitle.textContent = "Richieste da WhatsApp";
    riga("Elenco non disponibile: " + (error.message || "niente connessione") + ".");
    return;
  }
  if (!data.length) {
    els.requestsTitle.textContent = "Richieste da WhatsApp";
    riga("Nessuna richiesta da oggi in poi.");
    return;
  }
  const daFare = data.filter(r => r.status === "pending");
  // tutte le righe di ogni richiesta: un link di pagamento vale per tutte
  const perCodice = {};
  data.forEach(r => { (perCodice[r.request_code] = perCodice[r.request_code] || []).push(r); });
  els.requestsTitle.textContent = daFare.length
    ? `Richieste da WhatsApp (${daFare.length} da confermare)`
    : "Richieste da WhatsApp";

  // prima da confermare, poi confermate, le annullate in fondo e chiuse
  // (riquadroAnnullati)
  const annullate = data.filter(r => r.status !== "pending" && r.status !== "confirmed");
  let inFondo = null;
  daFare.concat(data.filter(r => r.status === "confirmed"), annullate).forEach(r => {
    const li = document.createElement("li");
    li.className = "vend-req is-" + r.status;
    const tour = schedaDa(r.excursion_id);
    const persone = [r.adults, r.kids, r.babies].map(n => n || 0).join("+");

    const testo = document.createElement("div");
    const titolo = document.createElement("strong");
    titolo.textContent = `${r.request_code} · ${tour ? titoloDi(tour) : r.excursion_id}${r.option_label ? " · " + r.option_label : ""}`;
    const sotto = document.createElement("span");
    const ora = r.status === "confirmed"
      ? (r.time ? " · ritrovo " + r.time.slice(0, 5) : "") + (r.meeting_point ? " · " + r.meeting_point : "")
      : (r.wanted_time ? " · chiede " + r.wanted_time : "");
    sotto.textContent = `${dataBreve(r.date)}${ora} · ${persone}${r.transfer ? " · con transfer" : ""}`;
    // chi e dove alloggia, se la richiesta li porta (dal 13 ottobre 2026)
    const chi = [r.customer_name, r.hotel].filter(Boolean).join(" · ");
    const stato = document.createElement("em");
    stato.className = "vend-req-stato";
    // Mandato il link, la richiesta aspetta il pagamento (15 ottobre 2026).
    const daPagare = r.status === "pending" && r.payment_sent_at;
    stato.textContent = daPagare ? "In attesa di pagamento" : (STATO_RICHIESTA[r.status] || r.status);
    testo.append(titolo, sotto);
    if (chi) testo.append(Object.assign(document.createElement("span"), { className: "vend-req-chi", textContent: chi }));
    if (daPagare) {
      testo.append(Object.assign(document.createElement("span"), {
        className: "vend-req-chi",
        textContent: `Link mandato il ${dataBreve(r.payment_sent_at.slice(0, 10))}: ${euro(r.payment_amount)}` +
          (r.payment_total > r.payment_amount ? ` di ${euro(r.payment_total)} (acconto)` : "")
      }));
    }
    testo.append(stato);
    li.append(testo);
    // Il messaggio WhatsApp com'e' partito, chiuso finche' non serve: e' lo
    // stesso che l'ufficio ha in chat, qui per non dover cambiare finestra.
    // Va sotto, largo quanto la riga: si aggiunge dopo i bottoni.
    let messaggio = null;
    if (r.request_message) {
      messaggio = document.createElement("details");
      messaggio.className = "vend-req-msg";
      const apri = document.createElement("summary");
      apri.textContent = "Messaggio WhatsApp";
      const corpo = document.createElement("pre");
      corpo.textContent = r.request_message;
      messaggio.append(apri, corpo);
    }

    // Da confermare: tutti e due. Annullata: si puo' confermare lo stesso (uno
    // sbaglio, un posto liberato). Confermata ma ancora qui vuol dire senza
    // numero (confermata prima del 2 ottobre): "Dai il ticket" glielo mette.
    const bottoni = document.createElement("div");
    bottoni.className = "vend-list-btns";
    const bottone = (scritta, fa) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "btn btn-soft";
      b.textContent = scritta;
      b.addEventListener("click", fa);
      bottoni.append(b);
    };
    // Si paga sempre prima della conferma (proprietario, 15 ottobre 2026).
    if (r.status === "pending") {
      bottone(r.payment_sent_at ? "Rimanda il pagamento" : "Manda il pagamento",
        () => apriPagamento(li, r, perCodice[r.request_code]));
    }
    bottone(r.status === "confirmed" ? "Dai il ticket" : "Conferma", () => apriConferma(li, r));
    if (r.status !== "cancelled") bottone("Annulla", () => annullaRichiesta(r));
    li.append(bottoni);
    if (messaggio) li.append(messaggio);
    if (annullate.includes(r)) {
      inFondo = inFondo || riquadroAnnullati(els.requests, annullate.length, "Annullate");
      inFondo.append(li);
    } else {
      els.requests.append(li);
    }
  });
}

// Confermare vuol dire anche dire al cliente dove e quando presentarsi: e'
// quello che vedra' nella sua pagina, come sul ticket di carta. La data si
// puo' cambiare, se l'ufficio ha proposto un altro giorno.
// E vuol dire dargli un ticket: numero e telefono obbligatori, e col numero la
// richiesta diventa un ticket (esce da qui, va in "Ultimi inseriti"). Il
// telefono serve perche' il cliente il ticket lo cerca con "Il mio ticket"
// (numero + telefono): il riquadro delle richieste, confermate tutte, sparisce
// (proprietario, 2/10/2026). Il sito non lo conosce, il messaggio parte dal
// WhatsApp del cliente: l'ufficio lo copia dalla chat.
function apriConferma(li, r) {
  mostra(els.requestsMsg, "");
  if (li.querySelector(".vend-edit")) return;   // gia' aperto

  const form = document.createElement("form");
  form.className = "vend-form vend-edit";
  form.noValidate = true;
  const id = "r" + r.id.slice(0, 8);
  form.innerHTML = `
    <label for="${id}Ticket">Ticket number</label>
    <input id="${id}Ticket" name="ticket_number" type="text" autocomplete="off" required />
    <label for="${id}Phone">Telefono del cliente</label>
    <input id="${id}Phone" name="phone" type="tel" inputmode="tel" autocomplete="off" placeholder="+44 7700 900123" required />
    <small class="vend-hint">Quello da cui ha scritto su WhatsApp, col + davanti: con numero e telefono il cliente ritrova il ticket.</small>
    <div class="vend-row">
      <div>
        <label for="${id}Date">Data</label>
        <input id="${id}Date" name="date" type="date" required />
      </div>
      <div>
        <label for="${id}Time">Ora ritrovo</label>
        <input id="${id}Time" name="time" type="time" />
      </div>
    </div>
    <label for="${id}Meeting">Meeting point</label>
    <input id="${id}Meeting" name="meeting_point" type="text" autocomplete="off" />
    <small class="vend-hint">Il cliente vedrà "Presentati alle … — meeting point". Dopo la conferma, "Rispondi su WhatsApp" gli prepara il messaggio.</small>
    <p class="vend-msg" role="alert" hidden></p>
    <div class="vend-row">
      <button class="btn btn-soft" type="button" data-edit-cancel>Lascia stare</button>
      <button class="btn btn-primary" type="submit">Conferma</button>
    </div>`;

  // come in apriModifica: nessun testo del database passa da innerHTML
  // Ora e meeting point partono da quello che sappiamo gia' (13 ottobre 2026):
  // l'ora del pulmino ricavata dall'hotel, o la partenza scelta dal cliente
  // se e' un'ora sola; il punto di raccolta, o l'hotel. Una fascia ("09:00 -
  // 12:00") non diventa un'ora: il campo resta vuoto, meglio che inventata.
  // L'ufficio li cambia se serve.
  const f = form.elements;
  f.date.value = r.date || "";
  f.time.value = r.time ? r.time.slice(0, 5) : (oraSola(r.pickup_time) || oraSola(r.wanted_time));
  f.meeting_point.value = r.meeting_point || r.pickup_point || "";
  // il telefono c'e' gia' se l'ufficio ha mandato il link di pagamento
  f.phone.value = r.phone || "";
  // Un'altra escursione della stessa richiesta gia' confermata: numero e
  // telefono si ripropongono, l'ufficio preme solo Conferma.
  numeriDellaRichiesta(r).then(numeri => {
    if (!numeri.length) return;
    if (!f.ticket_number.value) f.ticket_number.value = numeri[0].replace(/-\d+$/, "");
    if (!f.phone.value) f.phone.value = numeri.telefono || "";
  });

  form.querySelector("[data-edit-cancel]").addEventListener("click", () => form.remove());
  form.addEventListener("submit", async event => {
    event.preventDefault();
    const msg = form.querySelector(".vend-msg");
    const numero = f.ticket_number.value.trim();
    const telefono = telefonoE164("", f.phone.value);
    if (!numero) { mostra(msg, "Manca il ticket number.", "errore"); f.ticket_number.focus(); return; }
    if (!f.phone.value.trim()) {
      mostra(msg, "Manca il telefono del cliente: copialo dalla chat WhatsApp.", "errore");
      f.phone.focus();
      return;
    }
    if (!telefono) {
      mostra(msg, "Telefono non valido: scrivilo col + e il prefisso (+44 7700 900123).", "errore");
      f.phone.focus();
      return;
    }
    if (!f.date.value) { mostra(msg, "Manca la data.", "errore"); return; }
    // Pagata col link Redsys: e' carta, e con un'escursione sola gli importi
    // della richiesta sono quelli del ticket, che cosi' entra nel foglio coi
    // suoi soldi. Con piu' escursioni non si sa come dividerli: totale e
    // pagato si scrivono con Modifica, in "Ultimi inseriti".
    const pagamento = {};
    if (r.payment_sent_at) {
      pagamento.payment_method = "card";
      const { data: stesse } = await sb.from("bookings").select("id")
        .eq("source", "whatsapp").eq("request_code", r.request_code);
      if (stesse && stesse.length === 1) {
        pagamento.total = r.payment_total;
        pagamento.deposit = r.payment_amount;
        pagamento.rest_to_pay = Math.round((r.payment_total - r.payment_amount) * 100) / 100;
      }
    }
    const salvato = await cambiaRichiesta(r, Object.assign(pagamento, {
      status: "confirmed",
      ticket_number: numeroLibero(numero, await numeriDellaRichiesta(r)),
      phone: telefono,
      date: f.date.value,
      time: f.time.value || null,
      meeting_point: f.meeting_point.value.trim() || null,
      confirmed_at: new Date().toISOString()
    }), msg);
    if (salvato) {
      mostra(els.requestsMsg, `${r.request_code} confermata: ora è il ticket ${salvato}, in "Ultimi inseriti".`, "ok");
      els.requestsMsg.append(rispostaBottone(r, {
        numero,
        telefono,
        date: f.date.value,
        time: f.time.value,
        meeting: f.meeting_point.value.trim()
      }));
      caricaUltimi();
    }
  });
  li.append(form);
  f.ticket_number.focus();
}

// UNA RICHIESTA, PIU' ESCURSIONI (20 ottobre 2026)
// Ogni escursione della richiesta e' una riga a se', e ticket_number nel
// database e' unico: col numero della prima, la seconda veniva rifiutata
// ("gia' inserito"). Il proprietario ha scelto: l'ufficio scrive un numero
// solo, la prima prende 1234, le altre 1234-2, 1234-3. Al cliente basta 1234:
// "Le mie prenotazioni" con numero e telefono mostra tutte le sue confermate.

// I ticket number gia' dati alle altre escursioni della stessa richiesta
// (in `.telefono` il telefono gia' scritto). Se non si leggono, nessuno:
// resta il controllo del database.
async function numeriDellaRichiesta(r) {
  const { data } = await sb.from("bookings").select("ticket_number, phone")
    .eq("source", "whatsapp").eq("request_code", r.request_code)
    .neq("id", r.id).not("ticket_number", "is", null);
  const righe = data || [];
  const numeri = righe.map(x => x.ticket_number);
  numeri.telefono = (righe.find(x => x.phone) || {}).phone || "";
  return numeri;
}

// Il numero scritto, o il primo "-2", "-3"... che la richiesta non ha ancora
// dato, se quel numero e' gia' di un'altra sua escursione. Un numero di un
// altro cliente invece resta com'e': il database lo rifiuta, ed e' giusto.
function numeroLibero(numero, numeri) {
  if (!numeri.includes(numero)) return numero;
  const base = numero.replace(/-\d+$/, "");
  let n = 2;
  while (numeri.includes(`${base}-${n}`)) n++;
  return `${base}-${n}`;
}

// ─── La risposta al cliente su WhatsApp ─────────────────────────────────────
// Confermata la richiesta, il cliente lo deve sapere dove sta: su WhatsApp,
// non sul sito (proprietario, 14 ottobre 2026: chi manda la richiesta
// difficilmente torna sull'app). Il bottone apre la chat col suo numero e il
// messaggio gia' scritto nella sua lingua, col link che riapre l'app sul suo
// ticket: all'ufficio resta solo da premere Invia. WhatsApp non lascia
// mandare un messaggio da solo a un sito: l'ultimo tocco e' dell'ufficio.
// I testi stanno qui e non in i18n.js perche' questa pagina e' in italiano e
// i18n.js non lo carica.
const RISPOSTA = {
  it: { posto: "Buone notizie: c'è posto ✅", paga: "Per confermare la prenotazione puoi pagare qui:", importo: "Da pagare: {n}", acconto: "È un acconto: il resto, {n}, lo paghi sul posto.", dopo: "Appena arriva il pagamento ti mandiamo la conferma con il ticket.", resto: "Il resto, {n}, lo paghi sul posto.", ciao: "Ciao {nome}!", ok: "La tua escursione è confermata ✅", ritrovo: "Ritrovo alle {ora}", ticket: "Ticket n. {n}", link: "Qui trovi il ticket, cosa portare e i dettagli:", fine: "Per qualsiasi cosa rispondi pure a questo messaggio. A presto!", locale: "it-IT", nome: "italiano" },
  en: { posto: "Good news: there's availability ✅", paga: "To confirm your booking, you can pay here:", importo: "Amount due: {n}", acconto: "This is a deposit: you pay the remaining {n} on the day.", dopo: "As soon as the payment arrives, we'll send you the confirmation with your ticket.", resto: "You pay the remaining {n} on the day.", ciao: "Hi {nome}!", ok: "Your excursion is confirmed ✅", ritrovo: "Meeting time {ora}", ticket: "Ticket no. {n}", link: "Your ticket, what to bring and all the details:", fine: "If you need anything, just reply to this message. See you soon!", locale: "en-GB", nome: "inglese" },
  es: { posto: "Buenas noticias: hay plazas ✅", paga: "Para confirmar la reserva puedes pagar aquí:", importo: "A pagar: {n}", acconto: "Es una señal: el resto, {n}, lo pagas allí.", dopo: "En cuanto llegue el pago te mandamos la confirmación con el ticket.", resto: "El resto, {n}, lo pagas allí.", ciao: "¡Hola {nome}!", ok: "Tu excursión está confirmada ✅", ritrovo: "Encuentro a las {ora}", ticket: "Ticket n.º {n}", link: "Aquí tienes el ticket, qué llevar y todos los detalles:", fine: "Para cualquier cosa, responde a este mensaje. ¡Hasta pronto!", locale: "es-ES", nome: "spagnolo" },
  fr: { posto: "Bonne nouvelle : il y a de la place ✅", paga: "Pour confirmer la réservation, vous pouvez payer ici :", importo: "À payer : {n}", acconto: "C'est un acompte : le reste, {n}, se paie sur place.", dopo: "Dès réception du paiement, nous vous envoyons la confirmation avec le ticket.", resto: "Le reste, {n}, se paie sur place.", ciao: "Bonjour {nome} !", ok: "Votre excursion est confirmée ✅", ritrovo: "Rendez-vous à {ora}", ticket: "Ticket n° {n}", link: "Votre ticket, quoi apporter et tous les détails :", fine: "Pour toute question, répondez simplement à ce message. À bientôt !", locale: "fr-FR", nome: "francese" },
  de: { posto: "Gute Nachrichten: Es sind Plätze frei ✅", paga: "Um die Buchung zu bestätigen, können Sie hier bezahlen:", importo: "Zu zahlen: {n}", acconto: "Das ist eine Anzahlung: Den Rest von {n} zahlen Sie vor Ort.", dopo: "Sobald die Zahlung eingegangen ist, schicken wir Ihnen die Bestätigung mit dem Ticket.", resto: "Den Rest von {n} zahlen Sie vor Ort.", ciao: "Hallo {nome}!", ok: "Ihr Ausflug ist bestätigt ✅", ritrovo: "Treffpunkt um {ora} Uhr", ticket: "Ticket Nr. {n}", link: "Ihr Ticket, was Sie mitbringen sollten und alle Details:", fine: "Bei Fragen antworten Sie einfach auf diese Nachricht. Bis bald!", locale: "de-DE", nome: "tedesco" }
};

// La lingua del cliente, dal messaggio che ha mandato. Francese e tedesco
// arrivano in italiano, con la riga "Lingua del cliente" in fondo (perUfficio
// in i18n.js); le richieste di prima di quella riga sembrano italiane, e
// l'ufficio cambia lingua dal menu accanto al bottone.
function rispostaLingua(messaggio) {
  const m = messaggio || "";
  const scritta = /Lingua del cliente: (francese|tedesco)/.exec(m);
  if (scritta) return scritta[1] === "francese" ? "fr" : "de";
  if (/Codice richiesta:|Ciao Isla!/.test(m)) return "it";
  if (/Código de solicitud:|¡Hola Isla!/.test(m)) return "es";
  return "en";
}

// La variante nella lingua del cliente: nel database c'e' il nome italiano.
function rispostaVariante(tour, etichetta, lingua) {
  if (!etichetta) return "";
  const scelte = (tour && tour.options && tour.options.choices) || [];
  const scelta = scelte.find(c => italiano(c.label) === etichetta);
  if (!scelta) return lingua === "it" ? etichetta : "";
  return typeof scelta.label === "string" ? scelta.label : (scelta.label[lingua] || scelta.label.en || etichetta);
}

function rispostaTesto(r, c, lingua) {
  const T = RISPOSTA[lingua];
  const metti = (testo, valori) => testo.replace(/\{(\w+)\}/g, (_, k) => valori[k]);
  const tour = schedaDa(r.excursion_id);
  const variante = rispostaVariante(tour, r.option_label, lingua);
  // a mezzogiorno: la data non scivola al giorno prima con il fuso
  const giorno = new Date(c.date + "T12:00:00").toLocaleDateString(T.locale, { weekday: "long", day: "numeric", month: "long" });
  const link = new URL("booking.html?code=" + encodeURIComponent(c.numero), SITO).href;
  // solo il nome, non il cognome: e' un messaggio fra persone
  const nome = (r.customer_name || "").trim().split(/\s+/)[0];
  const righe = [
    (nome ? metti(T.ciao, { nome }) + " " : "") + T.ok,
    "",
    "*" + (tour ? titoloDi(tour) : r.excursion_id) + (variante ? " · " + variante : "") + "*",
    "📅 " + giorno
  ];
  if (c.time) righe.push("🕗 " + metti(T.ritrovo, { ora: c.time }));
  if (c.meeting) righe.push("📍 " + c.meeting);
  righe.push("🎫 " + metti(T.ticket, { n: c.numero }));
  // pagato un acconto: il resto si paga sul posto, e il cliente lo rilegge qui
  if (r.payment_total > r.payment_amount) righe.push("💶 " + metti(T.resto, { n: soldiIn(r.payment_total - r.payment_amount, T.locale) }));
  righe.push("", T.link, link, "", T.fine);
  return righe.join("\n");
}

// Il menu della lingua e il bottone verde, sotto il messaggio "confermata".
function rispostaBottone(r, c) {
  const box = document.createElement("span");
  box.className = "vend-risposta";
  const lingua = document.createElement("select");
  lingua.setAttribute("aria-label", "Lingua del messaggio");
  Object.keys(RISPOSTA).forEach(k => lingua.append(new Option(RISPOSTA[k].nome, k)));
  lingua.value = rispostaLingua(r.request_message);
  const vai = document.createElement("a");
  vai.className = "btn btn-primary";
  vai.target = "_blank";
  vai.rel = "noopener noreferrer";
  vai.textContent = "Rispondi su WhatsApp";
  const aggiorna = () => {
    vai.href = "https://wa.me/" + c.telefono.replace(/\D/g, "") + "?text=" + encodeURIComponent(rispostaTesto(r, c, lingua.value));
  };
  lingua.addEventListener("change", aggiorna);
  aggiorna();
  box.append(lingua, vai);
  return box;
}

// "94 €" nella lingua del cliente: "94,50 €", "€94.50".
function soldiIn(n, locale) {
  return Number(n).toLocaleString(locale, { style: "currency", currency: "EUR", minimumFractionDigits: n % 1 ? 2 : 0 });
}

// ─── Il link di pagamento ───────────────────────────────────────────────────
// Si paga sempre prima della conferma, il totale o un acconto (proprietario,
// 15 ottobre 2026). L'ufficio crea il link sul portale Redsys, lo incolla qui
// con gli importi e il telefono del cliente, e il bottone apre WhatsApp col
// messaggio gia' scritto nella sua lingua. Un link vale per tutta la richiesta:
// si scrive uguale su tutte le sue righe ancora da confermare. La richiesta
// resta 'pending' (supabase/modifiche/2026-10-15-link-pagamento.sql).
function apriPagamento(li, r, righe) {
  mostra(els.requestsMsg, "");
  if (li.querySelector(".vend-edit")) return;   // gia' aperto

  const form = document.createElement("form");
  form.className = "vend-form vend-edit";
  form.noValidate = true;
  const id = "p" + r.id.slice(0, 8);
  form.innerHTML = `
    <label for="${id}Phone">Telefono del cliente</label>
    <input id="${id}Phone" name="phone" type="tel" inputmode="tel" autocomplete="off" placeholder="+44 7700 900123" required />
    <small class="vend-hint">Quello da cui ha scritto su WhatsApp, col + davanti.</small>
    <div class="vend-row">
      <div>
        <label for="${id}Total">Totale €</label>
        <input id="${id}Total" name="total" type="number" inputmode="decimal" min="0" step="0.01" required />
      </div>
      <div>
        <label for="${id}Now">Da pagare adesso €</label>
        <input id="${id}Now" name="now" type="number" inputmode="decimal" min="0" step="0.01" required />
      </div>
    </div>
    <small class="vend-hint">Di tutta la richiesta${righe.length > 1 ? ` (${righe.length} escursioni)` : ""}. Se adesso paga meno del totale è un acconto: il resto lo paga sul posto.</small>
    <label for="${id}Link">Link di pagamento (Redsys)</label>
    <input id="${id}Link" name="link" type="url" inputmode="url" autocomplete="off" placeholder="https://…" required />
    <p class="vend-msg" role="alert" hidden></p>
    <div class="vend-row">
      <button class="btn btn-soft" type="button" data-edit-cancel>Lascia stare</button>
      <button class="btn btn-primary" type="submit">Salva</button>
    </div>`;

  // come in apriModifica: nessun testo del database passa da innerHTML
  const f = form.elements;
  f.phone.value = r.phone || "";
  // Il totale, la prima volta, si legge dal messaggio del cliente (3 dicembre
  // 2026): e' quello che ha visto sul sito, sconto compreso. Il telefono no:
  // il sito non lo conosce, WhatsApp non lo dice a nessuna pagina.
  const dalMessaggio = totaleDalMessaggio(r.request_message);
  f.total.value = r.payment_total != null ? r.payment_total : (dalMessaggio != null ? dalMessaggio : "");
  f.now.value = r.payment_amount != null ? r.payment_amount : "";
  f.link.value = r.payment_link || "";
  // il totale ricopiato in "adesso" finche' l'ufficio non lo cambia: quasi
  // sempre si paga tutto
  if (!f.now.value) f.now.value = f.total.value;
  let adessoToccato = r.payment_amount != null;
  f.now.addEventListener("input", () => { adessoToccato = true; });
  f.total.addEventListener("input", () => { if (!adessoToccato) f.now.value = f.total.value; });

  form.querySelector("[data-edit-cancel]").addEventListener("click", () => form.remove());
  form.addEventListener("submit", async event => {
    event.preventDefault();
    const msg = form.querySelector(".vend-msg");
    const telefono = telefonoE164("", f.phone.value);
    const totale = parseFloat(f.total.value);
    const adesso = parseFloat(f.now.value);
    const link = f.link.value.trim();
    if (!telefono) { mostra(msg, "Telefono non valido: scrivilo col + e il prefisso (+44 7700 900123).", "errore"); f.phone.focus(); return; }
    if (!(totale > 0)) { mostra(msg, "Manca il totale.", "errore"); f.total.focus(); return; }
    if (!(adesso > 0) || adesso > totale) { mostra(msg, "Da pagare adesso: più di zero e non più del totale.", "errore"); f.now.focus(); return; }
    // solo un indirizzo vero: va in un link che il cliente tocca
    if (!/^https:\/\/\S+$/.test(link)) { mostra(msg, "Il link deve cominciare con https://", "errore"); f.link.focus(); return; }
    const nuovo = {
      phone: telefono,
      payment_link: link,
      payment_total: totale,
      payment_amount: adesso,
      payment_sent_at: new Date().toISOString()
    };
    try {
      const { data, error } = await sb.from("bookings").update(nuovo)
        .eq("source", "whatsapp").eq("request_code", r.request_code).eq("status", "pending")
        .select("id");
      if (error || !data || !data.length) throw error || new Error("nessuna riga");
    } catch (err) {
      console.error(err);
      mostra(msg, "Non sono riuscito a salvare. Controlla la connessione e riprova.", "errore");
      return;
    }
    await caricaRichieste();
    mostra(els.requestsMsg, `${r.request_code}: link salvato. Ora mandalo al cliente.`, "ok");
    els.requestsMsg.append(pagamentoBottone(righe, Object.assign({}, r, nuovo)));
  });
  li.append(form);
  f.phone.focus();
}

// Il totale scritto dal sito in fondo al messaggio WhatsApp (lista.js):
// "Totale: €90", "Total: €90", "Totale con lo sconto: €85,50"; francese e
// tedesco arrivano in italiano. Vale l'ultimo: dopo il totale di ogni
// escursione vengono quello di tutta la lista e quello con lo sconto.
// Se l'ultimo e' "solo le escursioni con il prezzo" il totale vero non lo
// sappiamo, e il campo resta vuoto: un numero a meta' e' peggio di niente.
function totaleDalMessaggio(testo) {
  if (!testo) return null;
  let ultimo = null;
  String(testo).split("\n").forEach(riga => {
    const m = riga.match(/^[\s·•\-]*(Totale|Total|Summe)\b([^:€]*):\s*€\s*(\d+(?:[.,]\d{1,2})?)/);
    if (m) ultimo = { parziale: m[2].includes("("), euro: parseFloat(m[3].replace(",", ".")) };
  });
  return ultimo && !ultimo.parziale && ultimo.euro > 0 ? ultimo.euro : null;
}

// Il messaggio col link, nella lingua del cliente: ogni escursione della
// richiesta col suo giorno, il link, quanto si paga e, se e' un acconto, che
// il resto si paga sul posto.
function pagamentoTesto(righe, r, lingua) {
  const T = RISPOSTA[lingua];
  const metti = (testo, valori) => testo.replace(/\{(\w+)\}/g, (_, k) => valori[k]);
  const nome = (r.customer_name || "").trim().split(/\s+/)[0];
  const testo = [(nome ? metti(T.ciao, { nome }) + " " : "") + T.posto, ""];
  righe.forEach(x => {
    const tour = schedaDa(x.excursion_id);
    const variante = rispostaVariante(tour, x.option_label, lingua);
    const giorno = new Date(x.date + "T12:00:00").toLocaleDateString(T.locale, { weekday: "long", day: "numeric", month: "long" });
    testo.push("*" + (tour ? titoloDi(tour) : x.excursion_id) + (variante ? " · " + variante : "") + "*", "📅 " + giorno, "");
  });
  testo.push(T.paga, r.payment_link, "", "💶 " + metti(T.importo, { n: soldiIn(r.payment_amount, T.locale) }));
  if (r.payment_total > r.payment_amount) {
    testo.push(metti(T.acconto, { n: soldiIn(r.payment_total - r.payment_amount, T.locale) }));
  }
  testo.push("", T.dopo);
  return testo.join("\n");
}

// Come rispostaBottone: il menu della lingua e il bottone verde.
function pagamentoBottone(righe, r) {
  const box = document.createElement("span");
  box.className = "vend-risposta";
  const lingua = document.createElement("select");
  lingua.setAttribute("aria-label", "Lingua del messaggio");
  Object.keys(RISPOSTA).forEach(k => lingua.append(new Option(RISPOSTA[k].nome, k)));
  lingua.value = rispostaLingua(r.request_message);
  const vai = document.createElement("a");
  vai.className = "btn btn-primary";
  vai.target = "_blank";
  vai.rel = "noopener noreferrer";
  vai.textContent = "Manda il link su WhatsApp";
  const aggiorna = () => {
    vai.href = "https://wa.me/" + r.phone.replace(/\D/g, "") + "?text=" + encodeURIComponent(pagamentoTesto(righe, r, lingua.value));
  };
  lingua.addEventListener("change", aggiorna);
  aggiorna();
  box.append(lingua, vai);
  return box;
}

// "9:30" o "09:30" diventa "09:30", quello che vuole il campo dell'ora;
// tutto il resto (una fascia, una parola) diventa "".
function oraSola(testo) {
  const m = /^\s*(\d{1,2}):(\d{2})\s*$/.exec(testo || "");
  return m && +m[1] < 24 && +m[2] < 60 ? m[1].padStart(2, "0") + ":" + m[2] : "";
}

async function annullaRichiesta(r) {
  mostra(els.requestsMsg, "");
  const tour = schedaDa(r.excursion_id);
  if (!confirm(`Annullare ${r.request_code} · ${tour ? titoloDi(tour) : r.excursion_id} del ${dataBreve(r.date)}?`)) return;
  const salvato = await cambiaRichiesta(r, { status: "cancelled" }, els.requestsMsg);
  if (salvato) mostra(els.requestsMsg, `${r.request_code} annullata. Avvisa il cliente su WhatsApp.`, "ok");
}

// Il cliente che ha chiesto gli avvisi sul telefono li riceve subito dopo
// Conferma o Annulla, invece di aspettare l'orologio (ogni 10 minuti). La
// funzione manda solo quello che il database dice di mandare, e mai due volte:
// se questa chiamata non arriva, ci pensa l'orologio.
// Vedi supabase/modifiche/2026-10-13-notifiche.sql.
// Col login del venditore (functions.invoke lo mette da solo): dal 16 ottobre
// 2026 la funzione risponde solo ai venditori e all'orologio.
function mandaAvvisi() {
  sb.functions.invoke("manda-notifiche", { body: {} }).catch(() => {});
}

async function cambiaRichiesta(r, nuovo, msg) {
  try {
    // .select(): se le regole non lasciano passare, non c'e' errore ma zero righe
    const { data, error } = await sb.from("bookings").update(nuovo).eq("id", r.id).select("id");
    if (error || !data || !data.length) throw error || new Error("nessuna riga");
    mandaAvvisi();
    await caricaRichieste();
    // chi conferma vuole il numero davvero salvato (1234-2, vedi numeroLibero)
    return nuovo.ticket_number || true;
  } catch (err) {
    console.error(err);
    // ticket_number e' unico: lo stesso numero non entra due volte
    if (err && err.code === "23505") {
      mostra(msg, `Il ticket ${nuovo.ticket_number} è già stato inserito: controlla il numero.`, "errore");
      return false;
    }
    mostra(msg, "Non sono riuscito a salvare. Controlla la connessione e riprova.", "errore");
    return false;
  }
}

// ─── Entrata e uscita ───────────────────────────────────────────────────────

async function entra(event) {
  event.preventDefault();
  mostra(els.loginMsg, "");
  const email = els.loginForm.elements.email.value.trim();
  const password = els.loginForm.elements.password.value;
  const { error } = await sb.auth.signInWithPassword({ email, password });
  if (error) {
    mostra(els.loginMsg, "Email o password sbagliate.", "errore");
    return;
  }
  await mostraPagina();
}

async function esci() {
  await sb.auth.signOut();
  venditore = null;
  await mostraPagina();
}

// Decide cosa si vede: l'entrata o il lavoro.
async function mostraPagina() {
  const { data: { session } } = await sb.auth.getSession();
  venditore = null;

  if (session) {
    const { data, error } = await sb.from("sellers").select("name").limit(1);
    if (error) {
      // Quasi sempre e' la rete. Non si esce: l'entrata resta valida, basta
      // riaprire la pagina quando c'e' campo.
      mostra(els.loading, "Niente connessione: riapri la pagina quando c'è campo.", "errore");
      return;
    }
    if (data.length) {
      venditore = data[0];
    } else {
      // Entrato, ma non e' un venditore: il database non gli darebbe niente.
      await sb.auth.signOut();
      mostra(els.loginMsg, "Questo account non è abilitato come venditore.", "errore");
    }
  }

  els.loading.hidden = true;
  els.login.hidden = !!venditore;
  els.work.hidden = !venditore;
  if (venditore) {
    els.sellerName.textContent = venditore.name;
    if (!els.seller.value) els.seller.value = venditore.name;
    caricaRichieste();
    caricaUltimi();
    preparaStatistiche();
  } else {
    // Chi esce non lascia i numeri dell'ufficio a chi entra dopo.
    els.statsBox.hidden = true;
    els.statsBox.open = false;
    els.stats.replaceChildren();
    rec.box.hidden = true;
    rec.box.open = false;
    rec.list.replaceChildren();
    avv.box.hidden = true;
    avv.box.open = false;
  }
}

// ─── Statistiche (solo ufficio) ─────────────────────────────────────────────
//
// Si contano le prenotazioni INSERITE nel periodo (created_at), non quelle che
// si fanno nel periodo: e' la domanda "quanto abbiamo venduto questo mese".
// Le annullate non entrano in nessun numero, si dice solo quante sono.
// I prezzi dei ticket NON si confrontano col catalogo (proprietario, 30
// settembre): si sommano come sono scritti.

let periodoStats = "questo";

// Primo istante del periodo e primo istante dopo, a mezzanotte di qui.
function limitiPeriodo(quale, oggi = new Date()) {
  const inizioMese = (a, m) => new Date(a, m, 1);
  const a = oggi.getFullYear(), m = oggi.getMonth();
  return quale === "scorso"
    ? { da: inizioMese(a, m - 1), a: inizioMese(a, m) }
    : { da: inizioMese(a, m), a: inizioMese(a, m + 1) };
}

// Il giorno (AAAA-MM-GG) in cui e' stata inserita, all'ora di Tenerife: un
// ticket salvato alle 00:30 e' di oggi, non di ieri come direbbe l'ora UTC.
function giornoLocale(iso) {
  const d = new Date(iso);
  const due = n => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${due(d.getMonth() + 1)}-${due(d.getDate())}`;
}

// Dai ticket grezzi ai numeri. Funzione pura: niente pagina, niente database,
// cosi' si prova da sola con dei ticket finti.
//   venduto      = somma dei Total
//   incassato    = Total meno To pay (un ticket "pagato tutto" ha To pay 0)
//   da incassare = somma dei To pay
// Un ticket senza Total (le richieste WhatsApp non ce l'hanno) conta come
// prenotazione e come persone, non come soldi.
// `codici`: { "MARCO": "Marco", … } da codici_sconto, per dire di chi e' il
// codice sconto di una richiesta online (21 ottobre 2026: si misura quanto la
// vendita online arriva dai clienti incontrati per strada). Senza, il codice
// resta da solo.
function calcolaStatistiche(righe, codici = {}) {
  const soldi = n => (n === null || n === undefined || n === "" ? null : Number(n));
  const tondo = n => Math.round(n * 100) / 100;
  const vive = righe.filter(r => r.status !== "cancelled");
  const s = {
    prenotazioni: vive.length,
    strada: vive.filter(r => r.source !== "whatsapp").length,
    whatsapp: vive.filter(r => r.source === "whatsapp").length,
    annullate: righe.length - vive.length,
    persone: 0, venduto: 0, incassato: 0, daIncassare: 0, senzaTotale: 0,
    escursioni: {}, venditori: {}, giorni: {}, codici: {}, colCodice: 0,
    // false se il database non ha ancora la colonna: niente tabella dei codici
    leggeCodici: righe.some(r => "discount_code" in r)
  };
  const aggiungi = (dove, chiave, r, persone, totale) => {
    const v = dove[chiave] || (dove[chiave] = { n: 0, persone: 0, venduto: 0 });
    v.n += 1;
    v.persone += persone;
    v.venduto = tondo(v.venduto + (totale || 0));
  };
  vive.forEach(r => {
    const persone = (r.adults || 0) + (r.kids || 0) + (r.babies || 0);
    const totale = soldi(r.total);
    const resto = soldi(r.rest_to_pay);
    s.persone += persone;
    if (totale === null) s.senzaTotale += 1;
    else {
      s.venduto += totale;
      s.incassato += totale - (resto || 0);
    }
    if (resto !== null) s.daIncassare += resto;
    aggiungi(s.escursioni, r.excursion_id || "", r, persone, totale);
    const chi = r.source === "whatsapp" ? "Richieste WhatsApp" : (r.seller || "").trim() || "Senza venditore";
    aggiungi(s.venditori, chi, r, persone, totale);
    aggiungi(s.giorni, giornoLocale(r.created_at), r, persone, totale);
    if (r.source === "whatsapp") {
      const codice = (r.discount_code || "").trim();
      if (codice) s.colCodice += 1;
      const nome = !codice ? "Senza codice"
        : codici[codice] ? `${codici[codice]} (${codice})` : codice;
      aggiungi(s.codici, nome, r, persone, totale);
      const v = s.codici[nome];
      v.confermate = (v.confermate || 0) + (r.status === "confirmed" ? 1 : 0);
    }
  });
  s.venduto = tondo(s.venduto);
  s.incassato = tondo(s.incassato);
  s.daIncassare = tondo(s.daIncassare);
  return s;
}

const euro = n => n.toLocaleString("it-IT", { minimumFractionDigits: 0, maximumFractionDigits: 2 }) + "\u00a0€";   // spazio che non va a capo

// Una tabellina: intestazioni e righe di testo. Testo e non HTML, perche' i
// nomi dei venditori li scrive chi compila il ticket.
function tabella(titolo, intestazioni, righe) {
  const box = document.createElement("div");
  box.className = "vend-stats-blocco";
  const h = document.createElement("h3");
  h.textContent = titolo;
  const t = document.createElement("table");
  t.className = "vend-stats-table";
  const tr = document.createElement("tr");
  intestazioni.forEach((x, i) => {
    const th = document.createElement("th");
    th.textContent = x;
    if (i) th.className = "num";
    tr.append(th);
  });
  const thead = document.createElement("thead");
  thead.append(tr);
  const tbody = document.createElement("tbody");
  righe.forEach(r => {
    const riga = document.createElement("tr");
    r.forEach((x, i) => {
      const td = document.createElement("td");
      td.textContent = x;
      if (i) td.className = "num";
      riga.append(td);
    });
    tbody.append(riga);
  });
  t.append(thead, tbody);
  box.append(h, t);
  return box;
}

function disegnaStatistiche(s) {
  els.stats.replaceChildren();
  if (!s.prenotazioni && !s.annullate) {
    els.stats.append(Object.assign(document.createElement("p"), {
      className: "vend-req-vuoto", textContent: "Nessuna prenotazione inserita in questo periodo."
    }));
    return;
  }

  // In alto i quattro numeri che si guardano per primi.
  const cifre = document.createElement("dl");
  cifre.className = "vend-stats-cifre";
  [
    ["Prenotazioni", String(s.prenotazioni),
      `strada ${s.strada} · WhatsApp ${s.whatsapp}` + (s.colCodice ? ` (${s.colCodice} col codice)` : "")],
    ["Persone", String(s.persone), ""],
    ["Venduto", euro(s.venduto), s.senzaTotale ? `${s.senzaTotale} senza Total` : ""],
    ["Già incassato", euro(s.incassato), `da incassare ${euro(s.daIncassare)}`]
  ].forEach(([nome, valore, nota]) => {
    const d = document.createElement("div");
    const dt = document.createElement("dt");
    dt.textContent = nome;
    const dd = document.createElement("dd");
    dd.textContent = valore;
    d.append(dt, dd);
    if (nota) d.append(Object.assign(document.createElement("small"), { textContent: nota }));
    cifre.append(d);
  });
  els.stats.append(cifre);
  if (s.annullate) {
    els.stats.append(Object.assign(document.createElement("p"), {
      className: "vend-hint", textContent: `Annullate nel periodo: ${s.annullate} (non contate sopra).`
    }));
  }

  const perN = (a, b) => b[1].n - a[1].n || b[1].venduto - a[1].venduto;
  const nomeEscursione = id => {
    const tour = schedaDa(id);
    return tour ? titoloDi(tour) : (id ? id : "Fuori catalogo");
  };
  els.stats.append(tabella("Escursioni più vendute", ["Escursione", "Pren.", "Persone", "Venduto"],
    Object.entries(s.escursioni).sort(perN)
      .map(([id, v]) => [nomeEscursione(id), v.n, v.persone, euro(v.venduto)])));
  els.stats.append(tabella("Per venditore", ["Venditore", "Pren.", "Persone", "Venduto"],
    Object.entries(s.venditori).sort(perN)
      .map(([chi, v]) => [chi, v.n, v.persone, euro(v.venduto)])));
  // Le richieste online col codice di un venditore: i clienti incontrati per
  // strada che poi comprano da soli. "Senza codice" sempre in fondo.
  if (s.whatsapp && s.leggeCodici) {
    els.stats.append(tabella("Richieste online, per codice", ["Codice", "Pren.", "Confermate", "Venduto"],
      Object.entries(s.codici)
        .sort((a, b) => (a[0] === "Senza codice") - (b[0] === "Senza codice") || perN(a, b))
        .map(([chi, v]) => [chi, v.n, v.confermate, euro(v.venduto)])));
  }
  els.stats.append(tabella("Giorno per giorno", ["Giorno", "Pren.", "Persone", "Venduto"],
    Object.entries(s.giorni).sort((a, b) => (a[0] < b[0] ? 1 : -1))
      .map(([g, v]) => [dataBreve(g), v.n, v.persone, euro(v.venduto)])));
}

async function caricaStatistiche() {
  const { da, a } = limitiPeriodo(periodoStats);
  mostra(els.statsMsg, "Un momento…");
  const colonne = "excursion_id, source, status, adults, kids, babies, total, rest_to_pay, seller, created_at";
  const leggi = quali => sb.from("bookings").select(quali)
    .gte("created_at", da.toISOString())
    .lt("created_at", a.toISOString())
    .limit(5000);
  // discount_code esiste solo dopo 2026-10-18-codici-sconto.sql: se il
  // database non ce l'ha, le statistiche escono lo stesso, senza codici
  let { data, error } = await leggi(colonne + ", discount_code");
  if (error) ({ data, error } = await leggi(colonne));
  if (error) {
    mostra(els.statsMsg, "Statistiche non disponibili: riprova quando c'è campo.", "errore");
    return;
  }
  // di chi e' ogni codice sconto; se non si legge, la tabella mostra il codice
  const { data: elenco } = await sb.from("codici_sconto").select("codice, venditore");
  const codici = Object.fromEntries((elenco || []).map(c => [c.codice, c.venditore]));
  mostra(els.statsMsg, "");
  disegnaStatistiche(calcolaStatistiche(data, codici));
}

// La sezione esiste solo per l'ufficio. Se la funzione is_office() non c'e'
// ancora nel database (SQL non lanciato) la risposta e' un errore: si tratta
// come un "no", e la pagina resta quella di sempre.
async function preparaStatistiche() {
  const { data, error } = await sb.rpc("is_office");
  const ufficio = !error && data === true;
  els.statsBox.hidden = !ufficio;
  // le recensioni si caricano subito: il titolo dice quante ce n'e' da leggere
  rec.box.hidden = !ufficio;
  avv.box.hidden = !ufficio;
  if (ufficio) { caricaRecensioni(); avvisiPrepara(); }
}

// ─── Recensioni (solo ufficio) ──────────────────────────────────────────────
//
// Le recensioni dei clienti (recensioni.js) arrivano "in attesa": escono nella
// home solo dopo "Pubblica". "Scarta" le cancella; una pubblicata si "Toglie"
// (si cancella) quando il cliente lo chiede (proprietario, 20 ottobre 2026).
// Il testo non si cambia: o si pubblica com'e', o si scarta.
// Solo l'ufficio (is_office), come le statistiche, e lo dice anche il database
// (supabase/modifiche/2026-10-20-recensioni2-ufficio.sql).
// La pagina sta in isla-ticket: la sezione si costruisce qui, cosi' non serve
// toccare due repository.

const FONTE_RECENSIONE = { isla: "Isla", tripadvisor: "Tripadvisor", facebook: "Facebook", google: "Google" };

const rec = (() => {
  const box = document.createElement("details");
  box.className = "vend-stats vend-rec";
  box.hidden = true;
  box.innerHTML = `
    <summary data-rec-title>Recensioni</summary>
    <div class="vend-stats-head">
      <p class="vend-rec-nota">Escono nella home ("Dicono di noi") solo dopo <strong>Pubblica</strong>. Il testo non si può cambiare: o si pubblica com'è, o si scarta.</p>
      <button type="button" class="btn btn-soft" data-rec-reload>Aggiorna</button>
    </div>
    <p class="vend-msg" data-rec-msg hidden></p>
    <ul class="vend-list" data-rec-list></ul>`;
  // sotto le statistiche; con una pagina vecchia senza statistiche, in fondo
  if (els.statsBox) els.statsBox.after(box);
  else els.work.append(box);
  return {
    box,
    title: box.querySelector("[data-rec-title]"),
    msg: box.querySelector("[data-rec-msg]"),
    list: box.querySelector("[data-rec-list]"),
    reload: box.querySelector("[data-rec-reload]")
  };
})();

// ─── Avvisi sul telefono (solo ufficio) ─────────────────────────────────────
//
// Richiesta nuova, ticket nuovo, recensione da approvare (proprietario, 22
// ottobre 2026: "per avere piu' controllo se qualcosa non va"). Si accendono
// telefono per telefono, qui. Li manda manda-notifiche, li mostra il service
// worker di Isla Ticket (isla-ticket/sw.js). Database:
// supabase/modifiche/2026-10-22-avvisi-ufficio.sql.
// Su iPhone solo con Isla Ticket installata sulla schermata Home: in Safari
// PushManager non c'e'.

const avv = (() => {
  const box = document.createElement("details");
  box.className = "vend-stats vend-avvisi";
  box.hidden = true;
  box.innerHTML = `
    <summary data-avv-title>Avvisi su questo telefono</summary>
    <div class="vend-stats-head">
      <p class="vend-rec-nota" data-avv-stato></p>
      <button type="button" class="btn btn-soft" data-avv-bottone hidden></button>
    </div>
    <p class="vend-msg" data-avv-msg hidden></p>`;
  rec.box.after(box);
  return {
    box,
    title: box.querySelector("[data-avv-title]"),
    stato: box.querySelector("[data-avv-stato]"),
    bottone: box.querySelector("[data-avv-bottone]"),
    msg: box.querySelector("[data-avv-msg]")
  };
})();

function avvisiPossibili() {
  return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window &&
    typeof VAPID_PUBLIC_KEY !== "undefined";
}

// La chiave pubblica VAPID, da testo a byte (come vuole pushManager.subscribe).
function avvisiChiaveUfficio() {
  const b64 = VAPID_PUBLIC_KEY.replace(/-/g, "+").replace(/_/g, "/");
  const pieno = b64 + "=".repeat((4 - b64.length % 4) % 4);
  return Uint8Array.from(atob(pieno), c => c.charCodeAt(0));
}

async function avvisiIscrizione() {
  // ready aspetta per sempre se il service worker non c'e': dopo 8 secondi si
  // smette e si dice che non va
  const reg = await Promise.race([
    navigator.serviceWorker.ready,
    new Promise((_, no) => setTimeout(() => no(new Error("service worker non pronto")), 8000))
  ]);
  return { reg, sub: await reg.pushManager.getSubscription() };
}

// Manda (o rimanda) l'indirizzo di questo telefono al database.
async function avvisiRegistra(sub) {
  const k = sub.toJSON().keys || {};
  const { error } = await sb.rpc("avvisami_ufficio", {
    p_endpoint: sub.endpoint, p_p256dh: k.p256dh, p_auth: k.auth
  });
  if (error) throw error;
}

function avvisiMostra(acceso) {
  avv.title.textContent = acceso ? "Avvisi su questo telefono: accesi" : "Avvisi su questo telefono";
  avv.bottone.hidden = false;
  avv.bottone.textContent = acceso ? "Spegni" : "Accendi";
  avv.bottone.dataset.acceso = acceso ? "1" : "";
  avv.stato.textContent = acceso
    ? "Arriva un avviso per ogni richiesta nuova, ticket nuovo e recensione da approvare. Le richieste dei clienti arrivano entro 10 minuti."
    : "Accendili per ricevere un avviso per ogni richiesta nuova, ticket nuovo e recensione da approvare.";
}

async function avvisiPrepara() {
  mostra(avv.msg, "");
  if (!avvisiPossibili()) {
    avv.bottone.hidden = true;
    avv.stato.textContent = /iPhone|iPad/.test(navigator.userAgent)
      ? "Su iPhone gli avvisi arrivano solo con Isla Ticket installata: in Safari tocca Condividi → Aggiungi alla schermata Home, poi apri Isla Ticket da lì."
      : "Questo browser non sa ricevere avvisi. Prova con Chrome.";
    return;
  }
  if (Notification.permission === "denied") {
    avv.bottone.hidden = true;
    avv.stato.textContent = "Gli avvisi sono bloccati per Isla Ticket: si riaccendono dalle impostazioni del telefono (Notifiche).";
    return;
  }
  try {
    const { sub } = await avvisiIscrizione();
    avvisiMostra(!!sub);
    // Gia' acceso: si rimanda l'indirizzo, cosi' il database ha sempre quello
    // giusto (il telefono a volte lo cambia da solo).
    if (sub) avvisiRegistra(sub).catch(() => {});
  } catch (err) {
    console.error(err);
    avvisiMostra(false);
  }
}

async function avvisiCambia() {
  const acceso = avv.bottone.dataset.acceso === "1";
  avv.bottone.disabled = true;
  mostra(avv.msg, "");
  try {
    if (acceso) {
      const { sub } = await avvisiIscrizione();
      if (sub) {
        await sb.rpc("smetti_avvisi_ufficio", { p_endpoint: sub.endpoint });
        await sub.unsubscribe();
      }
      avvisiMostra(false);
      mostra(avv.msg, "Avvisi spenti su questo telefono.", "ok");
      return;
    }
    // Il permesso si chiede per primo, appena toccato il bottone: l'iPhone lo
    // concede solo se la domanda parte dal tocco, non dopo un'attesa.
    if (await Notification.requestPermission() !== "granted") {
      avvisiPrepara();
      return;
    }
    const { reg, sub } = await avvisiIscrizione();
    const nuova = sub || await reg.pushManager.subscribe({
      userVisibleOnly: true, applicationServerKey: avvisiChiaveUfficio()
    });
    await avvisiRegistra(nuova);
    avvisiMostra(true);
    mostra(avv.msg, "Avvisi accesi su questo telefono.", "ok");
  } catch (err) {
    console.error(err);
    mostra(avv.msg, "Non sono riuscito a cambiare gli avvisi: " + (err.message || "controlla la connessione") + ".", "errore");
  } finally {
    avv.bottone.disabled = false;
  }
}

avv.bottone.addEventListener("click", avvisiCambia);

function meseBreve(iso) {
  const [a, m] = iso.split("-").map(Number);
  return new Date(a, m - 1, 1).toLocaleDateString("it-IT", { month: "long", year: "numeric" });
}

async function caricaRecensioni() {
  const { data, error } = await sb
    .from("recensioni")
    .select("id, excursion_id, stelle, testo, nome, lingua, mese, fonte, stato, created_at")
    .order("created_at", { ascending: false })
    .limit(300);

  rec.list.replaceChildren();
  const riga = testo => rec.list.append(
    Object.assign(document.createElement("li"), { className: "vend-req-vuoto", textContent: testo }));
  if (error) {
    rec.title.textContent = "Recensioni";
    riga("Elenco non disponibile: " + (error.message || "niente connessione") + ".");
    return;
  }
  const daLeggere = data.filter(r => r.stato === "in_attesa");
  const pubblicate = data.filter(r => r.stato === "pubblicata");
  rec.title.textContent = daLeggere.length ? `Recensioni (${daLeggere.length} da leggere)` : "Recensioni";
  if (!daLeggere.length) riga("Nessuna recensione da leggere.");

  const voce = r => {
    const li = document.createElement("li");
    li.className = "vend-rec-voce";
    const testo = document.createElement("div");
    const titolo = document.createElement("strong");
    titolo.textContent = `${r.stelle ? "★".repeat(r.stelle) + "☆".repeat(5 - r.stelle) : "Consiglia"} · ${r.nome}`;
    const tour = r.excursion_id ? schedaDa(r.excursion_id) : null;
    const sotto = document.createElement("span");
    sotto.textContent = [
      meseBreve(r.mese),
      tour ? titoloDi(tour) : r.excursion_id,
      r.lingua.toUpperCase(),
      r.fonte !== "isla" ? "da " + (FONTE_RECENSIONE[r.fonte] || r.fonte) : ""
    ].filter(Boolean).join(" · ");
    testo.append(titolo, sotto);
    if (r.testo) {
      const corpo = document.createElement("p");
      corpo.className = "vend-rec-testo";
      corpo.textContent = r.testo;
      testo.append(corpo);
    }
    li.append(testo);
    const bottoni = document.createElement("div");
    bottoni.className = "vend-list-btns";
    const bottone = (scritta, fa) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "btn btn-soft";
      b.textContent = scritta;
      b.addEventListener("click", fa);
      bottoni.append(b);
    };
    if (r.stato === "in_attesa") {
      bottone("Pubblica", () => pubblicaRecensione(r));
      bottone("Scarta", () => togliRecensione(r, `Scartare la recensione di ${r.nome}? Si cancella e non si recupera.`, "scartata"));
    } else {
      bottone("Togli", () => togliRecensione(r, `Togliere dal sito la recensione di ${r.nome}? Si cancella e non si recupera.`, "tolta"));
    }
    li.append(bottoni);
    return li;
  };

  daLeggere.forEach(r => rec.list.append(voce(r)));
  if (pubblicate.length) {
    const dentro = riquadroAnnullati(rec.list, pubblicate.length, "Pubblicate");
    pubblicate.forEach(r => dentro.append(voce(r)));
  }
}

async function pubblicaRecensione(r) {
  mostra(rec.msg, "");
  // .select(): se le regole non lasciano passare, non c'e' errore ma zero righe
  const { data, error } = await sb.from("recensioni")
    .update({ stato: "pubblicata", pubblicata_at: new Date().toISOString() })
    .eq("id", r.id).select("id");
  if (error || !data || !data.length) {
    mostra(rec.msg, "Non sono riuscito a pubblicarla. Controlla la connessione e riprova.", "errore");
    return;
  }
  mostra(rec.msg, `La recensione di ${r.nome} è pubblicata: ora si vede nella home.`, "ok");
  caricaRecensioni();
}

async function togliRecensione(r, domanda, fatto) {
  mostra(rec.msg, "");
  if (!confirm(domanda)) return;
  const { data, error } = await sb.from("recensioni").delete().eq("id", r.id).select("id");
  if (error || !data || !data.length) {
    mostra(rec.msg, "Non sono riuscito a cancellarla. Controlla la connessione e riprova.", "errore");
    return;
  }
  mostra(rec.msg, `La recensione di ${r.nome} è ${fatto}.`, "ok");
  caricaRecensioni();
}

// ─── Avvio ──────────────────────────────────────────────────────────────────

riempiEscursioni();
riempiPaesi();

els.loginForm.addEventListener("submit", entra);
els.company.addEventListener("change", varianteDellaCompagnia);
els.company.addEventListener("change", () =>
  pagamentoDellaScheda(els.payment, schedaDa(els.exc.value), els.company.value));
els.logout.addEventListener("click", esci);
els.form.addEventListener("submit", salva);
els.searchForm.addEventListener("submit", cerca);
els.searchReset.addEventListener("click", tornaAgliUltimi);
// Una richiesta mandata mentre la pagina e' aperta: si vede senza ricaricare.
els.requestsReload.addEventListener("click", () => { mostra(els.requestsMsg, ""); caricaRichieste(); });
// Le statistiche si chiedono al database solo quando la tendina si apre.
els.statsBox.addEventListener("toggle", () => { if (els.statsBox.open) caricaStatistiche(); });
els.statsReload.addEventListener("click", caricaStatistiche);
rec.reload.addEventListener("click", () => { mostra(rec.msg, ""); caricaRecensioni(); });
document.querySelectorAll("[data-stats-period]").forEach(btn => btn.addEventListener("click", () => {
  periodoStats = btn.dataset.statsPeriod;
  document.querySelectorAll("[data-stats-period]").forEach(b =>
    b.setAttribute("aria-pressed", String(b === btn)));
  caricaStatistiche();
}));
// "Ticket … salvato" resta finche' non si comincia il ticket successivo.
els.form.addEventListener("input", () => {
  if (els.msg.classList.contains("is-ok")) mostra(els.msg, "");
});
[els.photoCam, els.photo].forEach(input => input.addEventListener("change", () => {
  if (!input.files[0]) return;              // aperta e chiusa senza scegliere
  sceltaFoto(input.files[0]);
  // L'altro pulsante si svuota: la foto buona e' una sola, quella appena scelta.
  (input === els.photo ? els.photoCam : els.photo).value = "";
  leggiDallaFoto();
}));
// Un campo in giallo, una volta toccato dal venditore, non e' piu' un dubbio.
els.form.addEventListener("input", e => e.target.classList.remove("vend-dubbio"));
els.form.addEventListener("change", e => e.target.classList.remove("vend-dubbio"));
els.exc.addEventListener("change", aggiornaEscursione);
els.option.addEventListener("change", aggiornaTransfer);
els.phone.addEventListener("input", aggiornaTelefono);
els.prefix.addEventListener("change", aggiornaTelefono);
[els.total, els.deposit, els.rest].forEach(i => i.addEventListener("input", aggiornaSoldi));

// Scegliere la nazionalita' propone il prefisso dello stesso paese.
els.nation.addEventListener("change", () => {
  const paese = PAESI.find(p => p.code === els.nation.value);
  if (paese) {
    els.prefix.value = paese.prefix;
    aggiornaTelefono();
  }
});

mostraPagina();
