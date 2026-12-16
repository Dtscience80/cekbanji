import { useState } from "react";
import {
  BookOpen,
  ExternalLink,
  Info,
  PhoneCall,
  ShieldCheck,
} from "lucide-react";

type InfoTab = "darurat" | "panduan" | "metodologi";

interface EmergencyContact {
  number: string;
  label: string;
  detail: string;
}

const EMERGENCY_CONTACTS: EmergencyContact[] = [
  {
    number: "117",
    label: "BNPB (Call Center Bencana)",
    detail: "Koordinasi darurat bencana & posko nasional 24 jam",
  },
  {
    number: "115",
    label: "BASARNAS (Pencarian & Pertolongan)",
    detail: "Evakuasi korban banjir & penyelamatan air",
  },
  {
    number: "112",
    label: "Layanan Darurat Terpadu",
    detail: "Panggilan darurat bebas pulsa kabupaten/kota",
  },
  {
    number: "123",
    label: "PLN (Kelistrikan Darurat)",
    detail: "Lapor tiang/gardu terendam & permintaan pemadaman aman",
  },
  {
    number: "119",
    label: "Ambulans / PSC Kemenkes",
    detail: "Bantuan medis darurat di lokasi terdampak",
  },
  {
    number: "110",
    label: "Kepolisian (Polri)",
    detail: "Pengaturan lalu lintas & pengamanan jalur evakuasi",
  },
];

const OFFICIAL_PORTALS = [
  {
    name: "Portal inaRISK BNPB",
    url: "https://inarisk.bnpb.go.id/",
    desc: "Peta kajian risiko multi-ancaman resmi Indonesia",
  },
  {
    name: "BMKG Peringatan Dini Cuaca",
    url: "https://www.bmkg.go.id/",
    desc: "Prakiraan hujan lebat, angin kencang & tinggi gelombang",
  },
  {
    name: "PetaBencana.id",
    url: "https://petabencana.id/",
    desc: "Peta pelaporan banjir partisipatif real-time",
  },
  {
    name: "BNPB (Pusdalops)",
    url: "https://bnpb.go.id/",
    desc: "Informasi resmi Badan Nasional Penanggulangan Bencana",
  },
];

export default function SafetyInfoSection() {
  const [activeTab, setActiveTab] = useState<InfoTab>("darurat");

  return (
    <section
      id="pusat-informasi"
      className="rounded-xl border border-slate-200 bg-white p-4 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-xs font-medium text-slate-500">
            Informasi Penting &amp; Kesiapsiagaan
          </div>
          <h2 className="text-sm font-bold text-slate-900 mt-0.5">
            Pusat Darurat &amp; Panduan Keselamatan
          </h2>
        </div>
      </div>

      {/* Segmented Tabs */}
      <div
        className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200"
        role="tablist"
        aria-label="Kategori informasi penting banjir"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "darurat"}
          onClick={() => setActiveTab("darurat")}
          className={`px-2 py-1.5 text-xs font-semibold rounded-md transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer ${
            activeTab === "darurat"
              ? "bg-white text-slate-900 shadow-xs"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <PhoneCall className="w-3.5 h-3.5 shrink-0 text-red-600" />
          <span>Darurat</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "panduan"}
          onClick={() => setActiveTab("panduan")}
          className={`px-2 py-1.5 text-xs font-semibold rounded-md transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer ${
            activeTab === "panduan"
              ? "bg-white text-slate-900 shadow-xs"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <ShieldCheck className="w-3.5 h-3.5 shrink-0 text-sky-600" />
          <span>Siaga Banjir</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "metodologi"}
          onClick={() => setActiveTab("metodologi")}
          className={`px-2 py-1.5 text-xs font-semibold rounded-md transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer ${
            activeTab === "metodologi"
              ? "bg-white text-slate-900 shadow-xs"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <BookOpen className="w-3.5 h-3.5 shrink-0 text-slate-600" />
          <span>Info Data</span>
        </button>
      </div>

      {/* Tab 1: Kontak Darurat */}
      {activeTab === "darurat" && (
        <div className="space-y-2.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2">
            {EMERGENCY_CONTACTS.map((item) => (
              <a
                key={item.number}
                href={`tel:${item.number}`}
                className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50/70 hover:bg-red-50/60 hover:border-red-200 px-3 py-2.5 transition-colors"
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 truncate">
                    {item.label}
                  </div>
                  <div className="text-[11px] text-slate-600 leading-snug">
                    {item.detail}
                  </div>
                </div>
                <span className="font-mono tabular-nums text-sm font-bold text-red-700 shrink-0">
                  {item.number}
                </span>
              </a>
            ))}
          </div>

          <div className="pt-2 border-t border-slate-100">
            <div className="text-xs font-semibold text-slate-700 mb-1.5">
              Tautan Resmi Pemantauan &amp; Peringatan Dini
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-1.5">
              {OFFICIAL_PORTALS.map((portal) => (
                <a
                  key={portal.url}
                  href={portal.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white hover:bg-sky-50/60 hover:border-sky-200 px-3 py-2 text-xs transition-colors"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-800 group-hover:text-sky-800 truncate">
                      {portal.name}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">
                      {portal.desc}
                    </div>
                  </div>
                  <ExternalLink className="w-3.5 h-3.5 text-slate-400 group-hover:text-sky-600 shrink-0" />
                </a>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Panduan Sebelum / Saat / Sesudah Banjir */}
      {activeTab === "panduan" && (
        <div className="space-y-2.5 text-xs leading-relaxed">
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 space-y-1">
            <div className="font-bold text-slate-900">
              1. Sebelum Banjir (Kesiapsiagaan)
            </div>
            <ul className="list-disc pl-4 text-slate-700 space-y-0.5">
              <li>
                Siapkan <strong>Tas Siaga Bencana</strong>: KTP/KK/ijazah dalam plastik
                kedap air, obat-obatan pribadi, senter, powerbank, dan air minum.
              </li>
              <li>
                Catat lokasi titik kumpul / posko pengungsian terdekat dan simpan nomor
                BPBD daerah serta <strong>117 / 115 / 112</strong>.
              </li>
              <li>
                Pindahkan barang elektronik dan kendaraan ke area yang lebih tinggi
                jika hujan lebat berlangsung lebih dari 2 jam.
              </li>
            </ul>
          </div>

          <div className="rounded-lg border border-amber-200 bg-amber-50/60 p-3 space-y-1">
            <div className="font-bold text-amber-950">
              2. Saat Banjir &amp; Genangan
            </div>
            <ul className="list-disc pl-4 text-amber-900 space-y-0.5">
              <li>
                Segera <strong>matikan saklar utama listrik (MCB)</strong> dan lepas
                regulator tabung gas bila air mulai memasuki rumah.
              </li>
              <li>
                Hindari menerobos jalan tergenang dengan arus deras atau kedalaman di
                atas 30 cm karena berisiko lubang/saluran terbuka tidak terlihat.
              </li>
              <li>
                Ikuti arahan evakuasi petugas BPBD, BASARNAS, atau aparat setempat.
              </li>
            </ul>
          </div>

          <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-3 space-y-1">
            <div className="font-bold text-emerald-950">
              3. Sesudah Banjir Surut
            </div>
            <ul className="list-disc pl-4 text-emerald-900 space-y-0.5">
              <li>
                Jangan langsung menyalakan listrik sebelum instalasi rumah dipastikan
                kering dan aman oleh teknisi.
              </li>
              <li>
                Waspada hewan berbisa dan penyakit pascabanjir; gunakan alas kaki
                pelindung saat membersihkan lumpur.
              </li>
            </ul>
          </div>
        </div>
      )}

      {/* Tab 3: Penjelasan Sumber Data & Disclaimer */}
      {activeTab === "metodologi" && (
        <div className="space-y-2.5 text-xs leading-relaxed text-slate-700">
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 space-y-1.5">
            <div className="font-bold text-slate-900 flex items-center gap-1.5">
              <Info className="w-3.5 h-3.5 text-sky-600 shrink-0" />
              <span>Beda Risiko inaRISK vs Laporan PetaBencana</span>
            </div>
            <p>
              <strong>inaRISK BNPB</strong> menampilkan kajian{" "}
              <em>kerawanan jangka panjang (historis)</em> berdasarkan parameter
              bahaya dan topografi. Wilayah yang berstatus aman pada inaRISK tetap
              bisa mengalami genangan sesaat apabila saluran drainase lokal tersumbat.
            </p>
            <p>
              <strong>PetaBencana.id</strong> menampilkan{" "}
              <em>laporan genangan aktif real-time</em> dari warga dan instansi terkait
              dalam 72 jam terakhir.
            </p>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 space-y-1">
            <div className="font-bold text-slate-900">
              Panduan Skala Tinggi Air &amp; Indeks
            </div>
            <ul className="list-disc pl-4 space-y-0.5">
              <li>
                <strong>Indeks 0 / NoData:</strong> Tidak terdeteksi di zona bahaya
                historis inaRISK.
              </li>
              <li>
                <strong>Rendah (0,01 – 0,33):</strong> Potensi genangan ringan &lt; 30 cm.
              </li>
              <li>
                <strong>Sedang (0,34 – 0,66):</strong> Potensi genangan 30 – 70 cm
                (waspada kendaraan).
              </li>
              <li>
                <strong>Tinggi (&gt; 0,66):</strong> Potensi banjir berulang &gt; 70 cm
                (siaga evakuasi).
              </li>
            </ul>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-3 text-[11px] text-slate-600 space-y-1.5">
            <div>
              <strong>Pembuat &amp; PIC Aplikasi:</strong> Fitra Hidiyanto — Pegawai{" "}
              <strong>Pusat Riset Teknologi Transportasi, BRIN</strong> (Badan Riset dan
              Inovasi Nasional).
            </div>
            <div>
              <strong>Penafian (Disclaimer):</strong> Seluruh data pada CekBanjir ID
              bersumber dari API publik inaRISK BNPB, PetaBencana.id, OpenStreetMap, dan
              ringkasan berita pencarian web untuk tujuan kewaspadaan dini. Untuk
              keputusan evakuasi dan kondisi lapangan mutakhir, selalu ikuti arahan
              resmi BPBD setempat, BMKG, dan aparat berwenang.
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
