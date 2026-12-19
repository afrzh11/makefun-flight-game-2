# Senja di Atas Kawah

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/afrzh11/makefun-flight-game-2/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/afrzh11/makefun-flight-game-2/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

Permainan terbang sore di atas pulau vulkanik. Kamu menerbangkan pesawat
baling-baling merah-krem mengelilingi gunung yang masih berasap: tembus
**12 ring bercahaya** di atas sawah terasering, desa pantai, dan laut yang
berkilau kena matahari terbenam — lalu **mendarat di landasan pantai timur**
sebelum bahan bakar habis dan langit gelap.

HUD instrumen menyala terus: ketinggian, kecepatan, kompas, horizon buatan,
bahan bakar, skor, dan panah penunjuk ring berikutnya. Ada peringatan stall,
asap kawah, cahaya lava, lampu desa, burung pulang, dan suara mesin
baling-baling yang disintesis langsung dengan WebAudio.

## Cara main

- **Enter / klik** — mulai terbang
- **◀ ▶ atau A/D** — miring & belok
- **▲ ▼** — naik & turun
- **W / S** (atau Shift/Ctrl) — tambah / kurangi gas
- **Mouse** — kemudi alternatif: gerakkan untuk miring dan naik-turun
- **M** — suara mati/hidup · **P** — jeda · **R** — terbang lagi

Ring tengah sempurna bernilai 800, ring biasa 500, dan setiap ring menambah
sedikit bahan bakar. Setelah ring ke-12, roda pendaratan turun saat kamu
mendekati landasan: mendaratlah pelan, lurus, dan sejajar landasan untuk
bonus bahan bakar dan waktu. Terlalu lambat membuat pesawat stall; menyentuh
laut atau lereng mengakhiri penerbangan.

## Menjalankan

Permainan ini statis murni (Canvas 2D, tanpa pustaka luar dan tanpa jaringan).
Buka `game/index.html` di peramban, atau sajikan folder `game/`:

```sh
python3 -m http.server 8123 --directory game
# lalu buka http://localhost:8123
```

Untuk membungkus dossier penyerahan make.fun:

```sh
MAKEFUN_OUTPUT_DIR=out node main.ts
```

## Lisensi

MIT — lihat [LICENSE](LICENSE).

---

Dibuat untuk bounty make.fun *best-flight-game-20261219-1200*. Mau ikut bikin
game dan rebut hadiahnya? Gabung lewat
[make.fun](https://make.fun/?ref=00whd2w5).
