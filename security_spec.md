# Security Specification — CekBanjir ID (`cameraReports`)

## 1. Data Invariants
- Setiap dokumen `/cameraReports/{reportId}` wajib dimiliki oleh pengguna Google yang sudah terverifikasi (`ownerId == request.auth.uid` dan `request.auth.token.email_verified == true`).
- `reportId` wajib berupa karakter alfanumerik, underscore, atau tanda hubung (`^[a-zA-Z0-9_\-]+$`, maks. 128 karakter).
- `lat` berada di rentang `[-90, 90]`, `lon` di `[-180, 180]`, `ispuValue` di `[0, 1000]`, dan `pm25` di `[0, 5000]`.
- `photoUrl` wajib berupa URL `https://` atau data URL gambar terkompresi (`data:image/jpeg;base64,...` / `data:image/webp;base64,...`) dengan batas ukuran `<= 240000` karakter.
- `createdAt` wajib menggunakan server timestamp (`request.time`), tidak boleh dipalsukan dari klien.
- Tidak ada operasi `update` yang dibuka dari klien (laporan bersifat append-only: buat atau hapus oleh pemiliknya saja).
- Pembacaan (`get` dan `list`) wajib terisolasi strictly pada `resource.data.ownerId == request.auth.uid`.

## 2. "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Create**: Write tanpa `request.auth` -> `PERMISSION_DENIED`.
2. **Unverified Email Spoof**: Write dengan `email_verified: false` -> `PERMISSION_DENIED`.
3. **Identity Spoofing**: Write dengan `ownerId: "victim-uid"` berbeda dari `request.auth.uid` -> `PERMISSION_DENIED`.
4. **Shadow Ghost Field**: Payload sah ditambah `isAdmin: true` -> ditolak oleh `keys().hasOnly(...)`.
5. **Poisoned Document ID**: `reportId` berisi 200 karakter acak atau spasi -> ditolak oleh `isValidId(reportId)`.
6. **Out-of-Range Coordinates**: `lat: 999` atau `lon: -200` -> `PERMISSION_DENIED`.
7. **Malicious Photo URI**: `photoUrl: "javascript:alert(1)"` atau `data:text/html;base64,...` -> ditolak regex skema URL.
8. **Oversized Photo Blob**: `photoUrl` melebihi `240000` karakter -> `PERMISSION_DENIED`.
9. **Spoofed Timestamp**: `createdAt` berupa string tanggal lampau alih-alih `request.time` -> `PERMISSION_DENIED`.
10. **Invalid Enum**: `inaRiskLevel: "critical"` atau `ispuCategory: "Unknown"` -> `PERMISSION_DENIED`.
11. **Blanket List Query**: Query `list` tanpa filter `where("ownerId", "==", uid)` -> ditolak oleh rule `resource.data.ownerId == request.auth.uid`.
12. **Cross-User Delete / Update**: Hapus atau ubah dokumen milik pengguna lain -> `PERMISSION_DENIED`.

## 3. Verifikasi Rule Logic
Semua skenario di atas diuji pada aturan di `DRAFT_firestore.rules` dan diverifikasi dengan `@firebase/eslint-plugin-security-rules` sebelum disalin ke `firestore.rules`.
