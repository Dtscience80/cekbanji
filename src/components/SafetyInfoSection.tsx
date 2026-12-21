import { useState } from "react";
import {
  Car,
  ExternalLink,
  Info,
  ShieldCheck,
  Waves,
  Wind,
} from "lucide-react";

type InfoTab = "banjir" | "udara" | "traffic";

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

const ISPU_GUIDE = [
  {
    range: "0 – 15,5 µg/m³",
    ispu: "ISPU 1–50",
    label: "Baik",
    badgeClass: "bg-emerald-600 text-white",
    note: "Aman untuk seluruh aktivitas luar ruang.",
  },
  {
    range: "15,6 – 55,4 µg/m³",
    ispu: "ISPU 51–100",
    label: "Sedang",
    badgeClass: "bg-blue-600 text-white",
    note: "Kelompok sensitif kurangi aktivitas berat di luar.",
  },
  {
    range: "55,5 – 150,4 µg/m³",
    ispu: "ISPU 101–200",
    label: "Tidak Sehat",
    badgeClass: "bg-yellow-500 text-slate-950",
    note: "Gunakan masker saat berkendara atau di luar ruangan.",
  },
  {
    range: "150,5 – 250,4 µg/m³",
    ispu: "ISPU 201–300",
    label: "Sangat Tidak Sehat",
    badgeClass: "bg-red-600 text-white",
    note: "Batasi aktivitas luar ruang bagi seluruh masyarakat.",
  },
  {
    range: "> 250,4 µg/m³",
    ispu: "ISPU >300",
    label: "Berbahaya",
    badgeClass: "bg-zinc-950 text-white border border-zinc-700",
    note: "Hindari keluar ruangan; pakai masker N95 bila darurat.",
  },
];

export default function SafetyInfoSection() {
  const [activeTab, setActiveTab] = useState<InfoTab>("banjir");

  return (
    <section
      id="pusat-informasi"
      className="rounded-xl border border-slate-200 bg-white p-4 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-xs font-medium text-slate-500">
            Informasi &amp; Panduan Keselamatan
          </div>
          <h2 className="text-sm font-bold text-slate-900 mt-0.5">
            Panduan Banjir, Kualitas Udara &amp; Lalu Lintas
          </h2>
        </div>
      </div>

      {/* Segmented Tabs: Banjir, Kualitas Udara, Traffic */}
      <div
        className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200"
        role="tablist"
        aria-label="Kategori informasi banjir, kualitas udara, dan lalu lintas"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "banjir"}
          onClick={() => setActiveTab("banjir")}
          className={`px-2 py-1.5 text-xs font-semibold rounded-md transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer ${
            activeTab === "banjir"
              ? "bg-white text-slate-900 shadow-xs"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <Waves className="w-3.5 h-3.5 shrink-0 text-sky-600" />
          <span>Banjir</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "udara"}
          onClick={() => setActiveTab("udara")}
          className={`px-2 py-1.5 text-xs font-semibold rounded-md transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer ${
            activeTab === "udara"
              ? "bg-white text-slate-900 shadow-xs"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <Wind className="w-3.5 h-3.5 shrink-0 text-emerald-600" />
          <span>Udara</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "traffic"}
          onClick={() => setActiveTab("traffic")}
          className={`px-2 py-1.5 text-xs font-semibold rounded-md transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer ${
            activeTab === "traffic"
              ? "bg-white text-slate-900 shadow-xs"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <Car className="w-3.5 h-3.5 shrink-0 text-amber-600" />
          <span>Traffic</span>
        </button>
      </div>

      {/* Tab 1: Informasi & Panduan Banjir */}
      {activeTab === "banjir" && (
        <div className="space-y-2.5 text-xs leading-relaxed">
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 space-y-1">
            <div className="font-bold text-slate-900 flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-sky-600 shrink-0" />
              <span>1. Sebelum Banjir (Kesiapsiagaan)</span>
            </div>
            <ul className="list-disc pl-4 text-slate-700 space-y-0.5">
              <li>
                Siapkan <strong>Tas Siaga Bencana</strong>: KTP/KK/ijazah dalam plastik
                kedap air, obat-obatan pribadi, senter, powerbank, dan air minum.
              </li>
              <li>
                Catat lokasi titik kumpul / posko pengungsian terdekat serta simpan nomor
                BPBD daerah setempat.
              </li>
              <li>
                Pindahkan barang elektronik dan kendaraan ke area lebih tinggi bila hujan
                lebat berlangsung lebih dari 2 jam.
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
                atas 30 cm karena risiko lubang/saluran terbuka tidak terlihat.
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

          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 space-y-1.5 text-slate-700">
            <div className="font-bold text-slate-900 flex items-center gap-1.5">
              <Info className="w-3.5 h-3.5 text-sky-600 shrink-0" />
              <span>Beda inaRISK BNPB vs PetaBencana.id</span>
            </div>
            <p>
              <strong>inaRISK BNPB</strong> menampilkan <em>kerawanan historis</em>{" "}
              (Indeks 0/NoData aman · Rendah 0,01–0,33 &lt;30 cm · Sedang 0,34–0,66
              30–70 cm · Tinggi &gt;0,66 &gt;70 cm).
            </p>
            <p>
              <strong>PetaBencana.id</strong> menampilkan{" "}
              <em>laporan genangan aktif real-time</em> dari warga dan instansi dalam 72
              jam terakhir.
            </p>
          </div>

          <div className="pt-1 space-y-1.5">
            <div className="text-xs font-semibold text-slate-700">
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

      {/* Tab 2: Informasi & Panduan Kualitas Udara (ISPU KLH) */}
      {activeTab === "udara" && (
        <div className="space-y-2.5 text-xs leading-relaxed text-slate-700">
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 space-y-2">
            <div className="font-bold text-slate-900 flex items-center gap-1.5">
              <Wind className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>Skala ISPU Indonesia (KLH) dari PM2.5</span>
            </div>
            <div className="space-y-1.5">
              {ISPU_GUIDE.map((item) => (
                <div
                  key={item.label}
                  className="flex items-start justify-between gap-2 rounded-md border border-slate-200/80 bg-white px-2.5 py-2"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap ${item.badgeClass}`}
                      >
                        {item.label}
                      </span>
                      <span className="font-mono tabular-nums text-[11px] font-semibold text-slate-800">
                        {item.ispu}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-600">{item.note}</div>
                  </div>
                  <span className="font-mono tabular-nums text-[11px] text-slate-500 whitespace-nowrap shrink-0 pt-0.5">
                    {item.range}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-lg border border-blue-200 bg-blue-50/60 p-3 space-y-1">
            <div className="font-bold text-blue-950">
              Tips Perlindungan Kesehatan
            </div>
            <ul className="list-disc pl-4 text-blue-900 space-y-0.5">
              <li>
                Saat kategori <strong>Tidak Sehat</strong> ke atas, gunakan masker (KF94/N95)
                terutama bila berkendara motor di jalur padat.
              </li>
              <li>
                Tutup ventilasi ruangan pada jam polusi puncak (pagi/sore hari) dan
                perbanyak minum air putih.
              </li>
              <li>
                Anak-anak, lansia, serta penderita asma/penyakit jantung perlu membatasi
                aktivitas fisik berat di luar ruang.
              </li>
            </ul>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 space-y-1">
            <div className="font-bold text-slate-900 flex items-center gap-1.5">
              <Info className="w-3.5 h-3.5 text-sky-600 shrink-0" />
              <span>Tentang Data Kualitas Udara</span>
            </div>
            <p className="text-slate-600">
              Nilai <strong>PM2.5</strong> dan <strong>PM10</strong> diambil otomatis dari{" "}
              <em>OpenWeatherMap Air Pollution API</em> setiap kali Anda mencari alamat,
              menggeser pin, atau menggunakan GPS, lalu dikonversi ke skala ISPU Indonesia.
            </p>
          </div>
        </div>
      )}

      {/* Tab 3: Informasi & Panduan Lalu Lintas (TomTom Traffic) */}
      {activeTab === "traffic" && (
        <div className="space-y-2.5 text-xs leading-relaxed text-slate-700">
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 space-y-2">
            <div className="font-bold text-slate-900 flex items-center gap-1.5">
              <Car className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              <span>Arti Warna Lapisan Lalu Lintas (TomTom)</span>
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center gap-2.5 rounded-md border border-slate-200/80 bg-white px-2.5 py-2">
                <span className="w-4 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                <div>
                  <div className="font-semibold text-slate-900">Hijau — Lancar</div>
                  <div className="text-[11px] text-slate-600">
                    Arus lalu lintas bergerak normal sesuai batas kecepatan ruas jalan.
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2.5 rounded-md border border-slate-200/80 bg-white px-2.5 py-2">
                <span className="w-4 h-1.5 rounded-full bg-amber-400 shrink-0" />
                <div>
                  <div className="font-semibold text-slate-900">Kuning — Padat</div>
                  <div className="text-[11px] text-slate-600">
                    Kecepatan menurun akibat kepadatan kendaraan, persimpangan, atau hujan.
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2.5 rounded-md border border-slate-200/80 bg-white px-2.5 py-2">
                <span className="w-4 h-1.5 rounded-full bg-red-600 shrink-0" />
                <div>
                  <div className="font-semibold text-slate-900">Merah — Macet</div>
                  <div className="text-[11px] text-slate-600">
                    Arus tersendat/berhenti; waspadai potensi genangan atau gangguan jalan.
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-amber-200 bg-amber-50/60 p-3 space-y-1">
            <div className="font-bold text-amber-950">
              Tips Berkendara Saat Hujan &amp; Macet
            </div>
            <ul className="list-disc pl-4 text-amber-900 space-y-0.5">
              <li>
                Aktifkan layer <strong>Lalu Lintas / Traffic</strong> bersamaan dengan{" "}
                <strong>inaRISK BNPB</strong> untuk mengidentifikasi titik macet yang
                berada di zona rawan genangan.
              </li>
              <li>
                Jika kemacetan terjadi di jalan rendah saat hujan lebat, pertimbangkan
                rute alternatif yang lebih tinggi.
              </li>
              <li>
                Jaga jarak pengereman lebih jauh, nyalakan lampu utama (bukan lampu
                hazard), dan jangan menerobos banjir di atas 30 cm.
              </li>
            </ul>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 space-y-1">
            <div className="font-bold text-slate-900 flex items-center gap-1.5">
              <Info className="w-3.5 h-3.5 text-sky-600 shrink-0" />
              <span>Cara Menggunakan Layer Traffic</span>
            </div>
            <p className="text-slate-600">
              Buka kontrol <strong>Layer inaRISK &amp; Peta</strong> di pojok kiri atas
              peta, lalu centang <strong>Lalu Lintas / Traffic (TomTom)</strong>. Layer
              ini dapat dinyalakan atau dimatikan secara terpisah dari overlay banjir
              inaRISK.
            </p>
          </div>
        </div>
      )}

      {/* Ringkasan PIC & Penafian */}
      <div className="rounded-lg border border-slate-200 bg-white p-3 text-[11px] text-slate-600 space-y-1 leading-relaxed">
        <div>
          <strong>Pembuat &amp; PIC Aplikasi:</strong> Fitra Hidiyanto —{" "}
          <strong>Pusat Riset Teknologi Transportasi, BRIN</strong>.
        </div>
        <div>
          <strong>Sumber &amp; Penafian:</strong> Data bersumber dari API publik inaRISK
          BNPB, PetaBencana.id, OpenWeatherMap, TomTom Traffic, OpenStreetMap, serta
          ringkasan berita web untuk kewaspadaan dini. Untuk evakuasi dan kondisi resmi,
          ikuti arahan BPBD, BMKG, dan aparat setempat. Kontak darurat nasional:{" "}
          <span className="font-mono font-semibold text-slate-800">
            BNPB 117 · BASARNAS 115 · Darurat 112 · PLN 123
          </span>
          .
        </div>
      </div>
    </section>
  );
}
