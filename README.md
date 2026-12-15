<img src="assets/cleana.svg" width="64" height="64" alt="">

# Cleana

PC-Gesundheit für Linux, Windows und macOS: überwachen, bereinigen, reparieren, Netzwerk messen und Programme **restlos** deinstallieren – mit animierter Oberfläche in einem eigenen Fenster.

![Rundgang durch Cleana](docs/bilder/cleana-rundgang.gif)

<table>
<tr>
<td><img src="docs/bilder/uebersicht.png" alt="Übersicht (Polarlicht, dunkel)"><br><sub>Übersicht – Polarlicht</sub></td>
<td><img src="docs/bilder/leistung.png" alt="Leistung (Kosmos)"><br><sub>Leistung – Kosmos</sub></td>
</tr>
<tr>
<td><img src="docs/bilder/netzwerk.png" alt="Netzwerk (Lagune)"><br><sub>Netzwerk – Lagune</sub></td>
<td><img src="docs/bilder/speicherplatz-karte.png" alt="Speicherplatz-Karte (Abendrot)"><br><sub>Speicherplatz-Karte – Abendrot</sub></td>
</tr>
<tr>
<td><img src="docs/bilder/hardware.png" alt="Hardware & Sensoren (Bergwald, hell)"><br><sub>Hardware &amp; Sensoren – Bergwald hell</sub></td>
<td><img src="docs/bilder/prozesse.png" alt="Prozesse"><br><sub>Prozesse</sub></td>
</tr>
<tr>
<td><img src="docs/bilder/autostart.png" alt="Autostart & Dienste"><br><sub>Autostart &amp; Dienste – Start beschleunigen</sub></td>
<td><img src="docs/bilder/einstellungen.png" alt="Wächter & Einstellungen"><br><sub>Wächter &amp; Einstellungen – Farbwelten</sub></td>
</tr>
</table>

<sub>Die Bilder stammen von einem frischen Ubuntu-24.04-Testrechner bei GitHub (Rechnername „runnervm…“, Benutzer „runner“). Darum fehlen dort Grafikkarte, Temperaturen und WLAN.</sub>

## Installieren

Fertige Pakete liegen unter **Releases**:

| System | Datei | Installation |
|---|---|---|
| Windows 10/11 | `Cleana-Setup-<Version>.exe` | ausführen (ohne Admin-Rechte möglich) |
| Ubuntu, Linux Mint, Debian | `cleana_<Version>_all.deb` | `sudo apt install ./cleana_<Version>_all.deb` |
| andere Linux-Systeme | `Cleana-<Version>-x86_64.AppImage` | ausführbar machen und starten (braucht Python 3) |
| macOS | – | aus dem Quellcode: `pip3 install psutil pywebview` und `python3 cleana.py` |

Unter Windows und macOS öffnet Cleana sein Fenster über pywebview (Windows: Edge WebView2, macOS: WebKit). Funktionen, die Linux-Werkzeuge brauchen (apt, flatpak, systemd, ufw, pkexec), melden dort, dass sie noch nicht verfügbar sind.

Pakete selbst bauen: `packaging/build_deb.sh`, `packaging/build_appimage.sh`, Windows über den GitHub-Ablauf `.github/workflows/release.yml` (PyInstaller + Inno Setup). Ein Tag `v<Version>` baut alles und legt das Release an.

## Starten aus dem Quellcode

```bash
./install.sh        # einmalig: Eintrag im Programmmenü anlegen
./cleana.py         # oder direkt starten
./cleana.py --tray      # nur im Hintergrund (Symbol neben der Uhr)
./cleana.py --browser   # im Chrome-App-Fenster statt GTK
```

Voraussetzungen (bei Linux Mint 22 vorhanden): `python3-psutil`, `gir1.2-webkit2-4.1`, `policykit-1` (pkexec). Optional: `smartmontools` (SMART), `zenity` (Dateiauswahl).

## Ansicht anpassen

Mit **−** und **+** in der Kopfzeile lässt sich die gesamte Oberfläche von 70 bis 150 % skalieren. Ein Klick auf die Prozentzahl stellt 100 % wieder her. Die Tastenkürzel sind **Strg + Minus**, **Strg + Plus** und **Strg + 0**. Unter **Wächter & Einstellungen → Darstellung** findest du die Direktwahl für 80, 90, 100, 110 und 120 %. Cleana speichert die Größe für den nächsten Start.

Unter **Darstellung → Farbwelt** wählst du Polarlicht, Lagune, Bergwald, Abendrot, Kosmos oder Gletscher. Jede Farbwelt lässt sich mit dem hellen und dunklen Modus kombinieren. Die Sonne oder der Mond oben rechts wechselt nur den Modus.

In der Übersicht öffnet **Details ansehen** die Begründung des Gesundheitswerts. Ein Klick auf eine Messkarte führt zum passenden Leistungsdiagramm. Für den Netzwerkverlauf kannst du zwischen einer, zwei und fünf Minuten wechseln.

## Funktionen

| Bereich | Inhalt |
|---|---|
| Übersicht | Gesundheitswert 0–100 mit Begründung, Live-Anzeigen für CPU, RAM, GPU, Temperatur, Netzwerk, Tipps |
| Leistung | Live-Verläufe (10 Min) für CPU/Kerne, RAM/Swap, Laufwerke, GPU, Netzwerk |
| Hardware & Sensoren | System, CPU, Mainboard/BIOS, Grafik, Bildschirme, alle Temperatur- und Lüftersensoren, Akku |
| Prozesse | Suchen, sortieren, beenden |
| Speicher | Partitionen, physische Laufwerke, SMART (Betriebsstunden, Abnutzung, defekte Sektoren) |
| Autostart & Dienste | Autostart ein/aus, Startzeit-Analyse, fehlgeschlagene Dienste neu starten |
| Protokolle | Fehler/Warnungen des Journals seit dem Start |
| Netzwerk | Öffentliche/lokale IP, Adapter, WLAN, Verbindungen pro Programm, offene Ports, Geräte im LAN, Ping/DNS-Test, Datenverbrauch pro Tag |
| Speedtest | Ping, Jitter, Download, Upload (speed.cloudflare.com) mit Verlauf |
| Bereinigung | Scan → Auswahl → Löschen: Caches, Vorschaubilder, Papierkorb, Browser-/Entwickler-Caches, APT-Cache, Journal, alte Logs, alte Kernel, Paket-Reste, Core-Dumps |
| Reparatur & Updates | Selbstdiagnose mit Empfehlungen, Updates (APT/Flatpak), dpkg/apt reparieren, Netzwerk/DNS, TRIM, Zeit, Rechte, Firewall, GRUB/initramfs |
| Programme | Programmliste (APT, Flatpak, AppImage, manuell), restlose Deinstallation mit Restesuche, **Installationsüberwachung** (Schnappschuss vorher/nachher), Installieren & Aufzeichnen, Rückstände-Finder |

### Seit Version 1.1

| Bereich | Inhalt |
|---|---|
| Wächter | Läuft im Hintergrund mit Symbol neben der Uhr, Benachrichtigungen bei Grenzwerten (Platte, Temperatur, RAM, SMART, Dienste, Updates, Prognose, neue Geräte), Meldungsprotokoll |
| Verlauf | Langzeitverlauf (SQLite, 30 Tage Minutenwerte, 1 Jahr Laufwerksbelegung) mit Prognose „voll am …“ |
| Speicherplatz-Karte | Kachelgrafik der Ordnergrößen zum Hineinklicken |
| Duplikate & große Dateien | Inhaltsvergleich, Vorschaubilder, Löschen nur in den Papierkorb |
| Netzwerk | Live-Verkehr pro Programm (TCP, ohne Admin-Rechte), Geräte benennen, Meldung bei neuen Geräten |
| Speedtest | Zeitplan, Vergleich mit Vertragswerten |
| Sicherheit | Ampel: Firewall, automatische Updates, Sicherheitsupdates, offene Ports, SSH, Bildschirmsperre, Auto-Login, Verschlüsselung, Secure Boot, Timeshift |
| Start beschleunigen | Vorschläge mit Begründung, Abschalten/Wieder einschalten |
| Timeshift | Optional Wiederherstellungspunkt vor riskanten Aktionen |
| Hardware | Eigene Lüfternamen, Programme auf der Grafikkarte |
| Bericht | Gesundheitsbericht als PDF im Ordner „Dokumente“ |
| Bedienung | Helles/dunkles Design, einklappbare Seitenleiste (Strg+B), Vollbild (F11), Tooltips im App-Design |

## Sicherheit

* Die Oberfläche läuft nur lokal (`127.0.0.1`, zufälliger Port, Zugangsschlüssel).
* Admin-Aktionen laufen über `pkexec` (Passwortabfrage von Linux Mint) und den Helfer `cleana_app/root_helper.py`, der nur fest hinterlegte Aktionen ausführt und Systemordner sowie persönliche Ordner (Dokumente, Bilder …) nie löscht.
* Vor dem Löschen bei Deinstallationen wird standardmäßig eine Sicherung angelegt: `~/.local/share/cleana/backups/`.
* Daten von Cleana: `~/.local/share/cleana/` (Aufzeichnungen, Speedtest-Verlauf, Datenverbrauch, SMART-Ergebnisse).

## Lizenz

MIT – siehe [LICENSE](LICENSE). Copyright (c) 2026 noosmedia.
