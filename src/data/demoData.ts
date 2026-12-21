import type {
  AiNewsResult,
  FloodReport,
  InaRiskResult,
  QuickChipPreset,
} from "../types/flood";
import { haversineKm } from "../utils/geo";

export const QUICK_CHIPS: QuickChipPreset[] = [
  {
    label: "Jl. Raya Puspiptek, Tangsel",
    query: "Jl. Raya Puspiptek, Muncul, Tangerang Selatan",
    lat: -6.355,
    lon: 106.6727,
  },
  {
    label: "Jl. Dayeuhkolot, Bandung",
    query: "Jl. Dayeuhkolot, Bandung",
    lat: -6.9889,
    lon: 107.6247,
  },
  {
    label: "Baleendah, Kab. Bandung",
    query: "Baleendah, Kab. Bandung",
    lat: -7.0022,
    lon: 107.6295,
  },
  {
    label: "Kemang, Jakarta Selatan",
    query: "Kemang, Jakarta Selatan",
    lat: -6.2607,
    lon: 106.8147,
  },
  {
    label: "Bekasi Utara",
    query: "Bekasi Utara",
    lat: -6.2088,
    lon: 107.0117,
  },
];

export const DEFAULT_LOCATION = {
  name: "Jl. Raya Puspiptek, Muncul, Kec. Setu, Kota Tangerang Selatan, Banten",
  shortName: "Jl. Raya Puspiptek, Muncul, Tangerang Selatan",
  lat: -6.355,
  lon: 106.6727,
};

interface DemoScenario {
  inaRisk: InaRiskResult;
  reports: Omit<FloodReport, "distanceKm">[];
  aiSummary: AiNewsResult["summary"];
}

function hoursAgoIso(hours: number): string {
  return new Date(Date.now() - hours * 3600 * 1000).toISOString();
}

const DEMO_SCENARIOS: Array<{
  keyword: string;
  centerLat: number;
  centerLon: number;
  scenario: DemoScenario;
}> = [
  {
    keyword: "puspiptek",
    centerLat: -6.355,
    centerLon: 106.6727,
    scenario: {
      inaRisk: {
        level: "low",
        label: "Risiko Rendah",
        description:
          "Koridor Jl. Raya Puspiptek – Muncul memiliki elevasi relatif baik dengan kerawanan banjir rendah, namun perlu mewaspadai genangan saluran drainase dan titik rendah sekitar aliran Kali Cisadane.",
        rawValue: "0.22",
      },
      reports: [
        {
          id: "demo-psp-1",
          lat: -6.3485,
          lon: 106.6632,
          createdAt: hoursAgoIso(1.2),
          title: "Genangan Simpang Muncul – Taman Tekno",
          text: "Genangan air hujan setinggi 20 cm di bahu jalan arah Viktor setelah hujan lebat. Lalu lintas masih dapat dilalui kendaraan roda empat.",
          waterDepthCm: 20,
          source: "Laporan Pengguna Jalan (Simulasi)",
          severity: "low",
        },
        {
          id: "demo-psp-2",
          lat: -6.3392,
          lon: 106.6805,
          createdAt: hoursAgoIso(3.5),
          title: "Kenaikan Debit Bantaran Sungai Cisadane",
          text: "Tinggi muka air Sungai Cisadane di sekitar Serpong meningkat kategori waspada; warga bantaran diimbau memantau kondisi saluran.",
          waterDepthCm: 45,
          source: "BPBD Tangerang Selatan (Simulasi)",
          severity: "medium",
        },
      ],
      aiSummary: {
        banjir:
          "Kawasan Jl. Raya Puspiptek dan Muncul, Setu relatif aman; genangan ringan lokal 15–20 cm sempat terjadi di titik drainase saat hujan sore.",
        traffic:
          "Arus lalu lintas koridor Puspiptek – Simpang Muncul terpantau lancar hingga padat ringan di jam pulang kerja.",
        udara:
          "Kualitas udara sekitar Serpong/Setu berada pada rentang Baik hingga Sedang berdasarkan simulasi PM2.5.",
        statusTerkini:
          "Koridor Jl. Raya Puspiptek dan kawasan Muncul, Setu secara umum terpantau lancar; genangan ringan lokal 15–20 cm sempat terjadi di beberapa titik drainase saat hujan sore.",
        sumberWaktu:
          "Simulasi Info BPBD Tangerang Selatan, TomTom Traffic & OpenWeatherMap (hari ini).",
        saranMitigasi:
          "Tetap waspada di cekungan menuju Simpang Muncul – Serpong dan cek kepadatan jalan sebelum melintasi jalur alternatif.",
        rawText: "",
      },
    },
  },
  {
    keyword: "dayeuhkolot",
    centerLat: -6.9889,
    centerLon: 107.6247,
    scenario: {
      inaRisk: {
        level: "high",
        label: "Risiko Tinggi",
        description:
          "Kawasan cekungan Sungai Citarum — Jl. Raya Dayeuhkolot memiliki riwayat kerawanan banjir tinggi pada peta inaRISK BNPB.",
        rawValue: "0.89",
      },
      reports: [
        {
          id: "demo-dk-1",
          lat: -6.9872,
          lon: 107.6258,
          createdAt: hoursAgoIso(1.5),
          title: "Genangan di Simpang Pasar Dayeuhkolot",
          text: "Air meluap dari saluran drainase dan menggenangi ruas jalan utama setinggi lutut orang dewasa. Kendaraan roda dua disarankan memutar.",
          waterDepthCm: 55,
          source: "Laporan Warga (Simulasi)",
          severity: "medium",
        },
        {
          id: "demo-dk-2",
          lat: -6.9935,
          lon: 107.6212,
          createdAt: hoursAgoIso(3),
          title: "Luapan Anak Sungai Citarum Citeureup",
          text: "Ketinggian air di permukiman bantaran sungai meningkat setelah hujan intensitas tinggi sejak sore.",
          waterDepthCm: 85,
          source: "BPBD Kab. Bandung (Simulasi)",
          severity: "high",
        },
        {
          id: "demo-dk-3",
          lat: -6.9791,
          lon: 107.6309,
          createdAt: hoursAgoIso(5),
          title: "Genangan Jalan Mohammad Toha KM 7",
          text: "Arus lalu lintas melambat akibat genangan air setinggi 25 cm di jalur lambat arah Bandung.",
          waterDepthCm: 25,
          source: "Relawan Kebencanaan (Simulasi)",
          severity: "low",
        },
      ],
      aiSummary: {
        banjir:
          "Terpantau genangan air 25–85 cm di beberapa titik cekungan Dayeuhkolot dan Citeureup akibat curah hujan lebat di hulu Citarum.",
        traffic:
          "Arus kendaraan di sekitar Pasar Dayeuhkolot dan Jl. Mohammad Toha melambat padat akibat genangan di jalur lambat.",
        udara:
          "Kualitas udara sekitar Bandung Selatan terpantau Sedang dengan kelembapan tinggi pascahujan.",
        statusTerkini:
          "Terpantau genangan air di beberapa titik cekungan Dayeuhkolot dan Citeureup dengan ketinggian 25–85 cm akibat curah hujan lebat di hulu Sungai Citarum.",
        sumberWaktu:
          "Simulasi Ringkasan BPBD Kab. Bandung, TomTom Traffic & OpenWeatherMap (hari ini).",
        saranMitigasi:
          "Hindari Jl. Raya Dayeuhkolot dekat jembatan Citarum untuk sementara; gunakan jalur alternatif via Bojongsoang – Buah Batu.",
        rawText: "",
      },
    },
  },
  {
    keyword: "baleendah",
    centerLat: -7.0022,
    centerLon: 107.6295,
    scenario: {
      inaRisk: {
        level: "high",
        label: "Risiko Tinggi",
        description:
          "Baleendah (Andir & Cieunteung) termasuk zona bahaya banjir tinggi berdasarkan kajian historis inaRISK BNPB.",
        rawValue: "0.92",
      },
      reports: [
        {
          id: "demo-be-1",
          lat: -7.0005,
          lon: 107.6261,
          createdAt: hoursAgoIso(2),
          title: "Banjir Kampung Cieunteung",
          text: "Genangan merendam jalan lingkungan di sekitar kolam retensi Cieunteung dengan tinggi muka air sekitar 75 cm.",
          waterDepthCm: 75,
          source: "BPBD Kab. Bandung (Simulasi)",
          severity: "high",
        },
        {
          id: "demo-be-2",
          lat: -7.0081,
          lon: 107.6194,
          createdAt: hoursAgoIso(4),
          title: "Genangan Jl. Raya Andir - Katapang",
          text: "Sebagian badan jalan tergenang air 35 cm, arus lalu lintas tersendat di kedua arah.",
          waterDepthCm: 35,
          source: "Laporan Warga (Simulasi)",
          severity: "medium",
        },
      ],
      aiSummary: {
        banjir:
          "Wilayah Cieunteung dan Andir, Baleendah mengalami genangan lokal setinggi 35–75 cm menyusul kenaikan debit Sungai Citarum.",
        traffic:
          "Kepadatan lalu lintas meningkat di ruas Andir – Katapang akibat penyempitan lajur yang dapat dilalui kendaraan.",
        udara:
          "Kualitas udara terpantau Baik–Sedang berkat hembusan angin dan hujan lokal di wilayah cekungan Bandung.",
        statusTerkini:
          "Wilayah Cieunteung dan Andir, Baleendah mengalami genangan lokal setinggi 35–75 cm menyusul kenaikan debit Sungai Citarum.",
        sumberWaktu:
          "Simulasi Pantauan BPBD Kab. Bandung, TomTom Traffic & OpenWeatherMap (hari ini).",
        saranMitigasi:
          "Gunakan rute alternatif melalui Jl. Siliwangi – Banjaran atau Jl. Terusan Buah Batu; pantau status pompa kolam retensi Cieunteung.",
        rawText: "",
      },
    },
  },
  {
    keyword: "kemang",
    centerLat: -6.2607,
    centerLon: 106.8147,
    scenario: {
      inaRisk: {
        level: "medium",
        label: "Risiko Sedang",
        description:
          "Koridor Kemang Raya dan bantaran Kali Krukut memiliki tingkat kerawanan sedang terhadap genangan akibat curah hujan ekstrem.",
        rawValue: "0.58",
      },
      reports: [
        {
          id: "demo-km-1",
          lat: -6.2634,
          lon: 106.8152,
          createdAt: hoursAgoIso(1),
          title: "Genangan Depan Jl. Kemang Raya Selatan",
          text: "Genangan setinggi 40 cm di titik cekungan dekat Kali Krukut. Petugas PPSU dan SDA sedang mengoperasikan pompa mobile.",
          waterDepthCm: 40,
          source: "PetaBencana Jakarta (Simulasi)",
          severity: "medium",
        },
        {
          id: "demo-km-2",
          lat: -6.2562,
          lon: 106.8118,
          createdAt: hoursAgoIso(3.5),
          title: "Luapan Saluran Jl. Kemang Timur",
          text: "Air sempat menggenangi lajur kiri setinggi 20 cm dan mulai berangsur surut.",
          waterDepthCm: 20,
          source: "Laporan Warga (Simulasi)",
          severity: "low",
        },
      ],
      aiSummary: {
        banjir:
          "Terjadi genangan 20–40 cm di beberapa titik rendah Jl. Kemang Raya dan Kemang Timur dekat aliran Kali Krukut.",
        traffic:
          "Lalu lintas arah Antasari – Kemang terpantau padat dengan kecepatan menurun akibat genangan di sisi kiri jalan.",
        udara:
          "Kualitas udara Jakarta Selatan terpantau Sedang; pengguna motor disarankan memakai masker di ruas jalan padat.",
        statusTerkini:
          "Terjadi genangan 20–40 cm di beberapa titik rendah Jl. Kemang Raya dan Kemang Timur dekat aliran Kali Krukut.",
        sumberWaktu:
          "Simulasi Info BPBD DKI Jakarta, TomTom Traffic & OpenWeatherMap (hari ini).",
        saranMitigasi:
          "Pengendara dari arah Antasari menuju Kemang disarankan melewati Jl. Pangeran Antasari layang atau Jl. Ampera Raya.",
        rawText: "",
      },
    },
  },
  {
    keyword: "bekasi",
    centerLat: -6.2088,
    centerLon: 107.0117,
    scenario: {
      inaRisk: {
        level: "medium",
        label: "Risiko Sedang",
        description:
          "Kecamatan Bekasi Utara berada pada zona kerawanan banjir kategori sedang dengan potensi genangan drainase saat hujan deras.",
        rawValue: "0.52",
      },
      reports: [
        {
          id: "demo-bk-1",
          lat: -6.2121,
          lon: 107.0079,
          createdAt: hoursAgoIso(2.5),
          title: "Genangan Perumahan Harapan Jaya",
          text: "Genangan air setinggi 30 cm di jalan utama perumahan akibat tingginya intensitas hujan lokal.",
          waterDepthCm: 30,
          source: "Laporan Warga (Simulasi)",
          severity: "medium",
        },
      ],
      aiSummary: {
        banjir:
          "Terdapat genangan ringan hingga sedang (sekitar 30 cm) di beberapa ruas permukiman Bekasi Utara, jalan arteri utama tetap dapat dilalui.",
        traffic:
          "Arus kendaraan di akses Bekasi Utara terpantau padat pada jam sibuk; kecepatan rata-rata menurun di dekat persimpangan utama.",
        udara:
          "Kualitas udara Bekasi Utara berada pada kategori Sedang hingga Tidak Sehat pada jam sibuk sore (simulasi).",
        statusTerkini:
          "Terdapat genangan ringan hingga sedang (sekitar 30 cm) di beberapa ruas permukiman Bekasi Utara, sementara jalan arteri utama masih dapat dilalui.",
        sumberWaktu:
          "Simulasi BPBD Kota Bekasi, TomTom Traffic & OpenWeatherMap (hari ini).",
        saranMitigasi:
          "Pastikan kendaraan tidak diparkir di area cekungan rendah, gunakan masker bila beraktivitas lama di luar, dan cek layer Traffic.",
        rawText: "",
      },
    },
  },
];

export function getDemoDataForLocation(
  locationName: string,
  lat: number,
  lon: number
): {
  inaRisk: InaRiskResult;
  reports: FloodReport[];
  totalIndonesiaReports: number;
  aiResult: AiNewsResult;
} {
  const lower = locationName.toLowerCase();
  const matched =
    DEMO_SCENARIOS.find((s) => lower.includes(s.keyword)) ??
    DEMO_SCENARIOS.find((s) => haversineKm(lat, lon, s.centerLat, s.centerLon) < 12);

  if (matched) {
    const reportsWithDist: FloodReport[] = matched.scenario.reports
      .map((r) => ({
        ...r,
        distanceKm: haversineKm(lat, lon, r.lat, r.lon),
      }))
      .sort((a, b) => a.distanceKm - b.distanceKm);

    return {
      inaRisk: matched.scenario.inaRisk,
      reports: reportsWithDist,
      totalIndonesiaReports: 42,
      aiResult: {
        location: locationName,
        checkedAt: new Date().toISOString(),
        summary: matched.scenario.aiSummary,
        sources: [
          {
            url: "https://inarisk.bnpb.go.id/",
            title: "Portal inaRISK BNPB — Kajian Risiko Bencana",
          },
          {
            url: "https://petabencana.id/",
            title: "PetaBencana.id — Pemantauan Banjir Real-Time",
          },
        ],
        isDemo: true,
      },
    };
  }

  // Fallback simulasi dinamis untuk titik koordinat lain di Indonesia
  const rawSyntheticReports: FloodReport[] = [
    {
      id: "demo-custom-1",
      lat: lat + 0.0085,
      lon: lon + 0.0062,
      distanceKm: haversineKm(lat, lon, lat + 0.0085, lon + 0.0062),
      createdAt: hoursAgoIso(2),
      title: "Genangan Drainase Lokal (Simulasi)",
      text: "Simulasi laporan genangan air setinggi 25 cm pada titik cekungan terdekat di sekitar lokasi pencarian.",
      waterDepthCm: 25,
      source: "Simulasi PetaBencana.id",
      severity: "low",
    },
    {
      id: "demo-custom-2",
      lat: lat - 0.014,
      lon: lon + 0.011,
      distanceKm: haversineKm(lat, lon, lat - 0.014, lon + 0.011),
      createdAt: hoursAgoIso(4.5),
      title: "Waspada Luapan Saluran (Simulasi)",
      text: "Simulasi laporan kenaikan debit air saluran penghubung sekitar 45 cm setelah hujan intensitas sedang.",
      waterDepthCm: 45,
      source: "Simulasi Relawan Lokal",
      severity: "medium",
    },
  ];
  const syntheticReports = [...rawSyntheticReports].sort(
    (a, b) => a.distanceKm - b.distanceKm
  );

  return {
    inaRisk: {
      level: "low",
      label: "Risiko Rendah",
      description:
        "Simulasi Mode Demo: Wilayah ini dimodelkan memiliki kerawanan banjir kategori rendah.",
      rawValue: "0.28",
    },
    reports: syntheticReports,
    totalIndonesiaReports: 42,
    aiResult: {
      location: locationName,
      checkedAt: new Date().toISOString(),
      summary: {
        banjir: `Mode Demo aktif untuk wilayah ${locationName}. Terpantau simulasi genangan ringan 25–45 cm pada titik cekungan.`,
        traffic: `Simulasi arus lalu lintas sekitar ${locationName} bergerak lancar hingga padat ringan; cek kartu Traffic untuk kecepatan.`,
        udara: `Simulasi kualitas udara sekitar ${locationName} berada pada kategori Baik hingga Sedang (PM2.5 simulasi).`,
        statusTerkini: `Mode Demo aktif untuk wilayah ${locationName}. Terpantau genangan ringan simulasi sekitar 25–45 cm pada titik cekungan di radius pemantauan.`,
        sumberWaktu: "Simulasi Data CekBanjir ID (diperbarui hari ini).",
        saranMitigasi:
          "Matikan Mode Demo di kanan atas untuk mengecek data langsung dari server inaRISK BNPB, PetaBencana.id, TomTom Traffic, OpenWeatherMap, dan Google Search AI.",
        rawText: "",
      },
      sources: [
        {
          url: "https://www.bmkg.go.id/",
          title: "BMKG — Prakiraan Cuaca & Peringatan Dini",
        },
        {
          url: "https://petabencana.id/",
          title: "PetaBencana.id — Peta Laporan Warga",
        },
      ],
      isDemo: true,
    },
  };
}
