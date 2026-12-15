# Accessibility map: Android and backend setup

The map screen uses the existing Flask service and its `backend/hazards.db` SQLite database. It does not create sample hazard reports. A new or empty database therefore returns zero nearby hazards until real reports are submitted.

## Start Flask

From the repository root:

```bash
cd backend
python -m pip install -r requirements.txt
python app.py
```

Flask binds to `0.0.0.0:5000` by default. Verify `http://localhost:5000/api/health` from the computer running Flask.

## Connect an Android phone

1. Connect the phone and computer to the same Wi-Fi network.
2. Find the computer's Wi-Fi IPv4 address (for example, `192.168.1.42`). Allow inbound TCP port 5000 through its firewall.
3. Start the mobile app. Open **Accessibility Map** and expand **Advanced settings and status**.
4. Set **Backend Server URL** to `http://<computer-ip>:5000`, such as `http://192.168.1.42:5000`. Do not use `localhost` on a physical phone.
5. Tap **Test Backend Connection**. The app calls `GET /api/health` and `GET /api/hazards/categories`.
6. Tap **Find Nearby Hazards (GPS)** and grant foreground location permission. The screen reports the current coordinates and sends them with the selected radius to `GET /api/hazards/nearby`.
7. Try 250 m, 500 m, 1 km, and 2.5 km. Refresh uses the phone's current GPS fix. Nearby counts are backend reports; LEFT/CENTRE/RIGHT counts remain local detection history.

If Android permission was denied, enable Location for the app in Android Settings and retry. If the app reports an unavailable location, turn on device location services and retry outdoors. If Flask is unreachable, check the URL, Wi-Fi, firewall, and that the server is still running.

For a development build, run `npx expo start --dev-client` from `sidewalk_ai_mobile`. The project has a cleartext LAN HTTP config plugin for local development URLs; rebuild the native app after native dependency or app config changes.

## Map and reports

- Category filters are fetched from `GET /api/hazards/categories`, which mirrors `Config.ALLOWED_HAZARD_TYPES`.
- Select a marker for category, stored severity, distance from the current GPS fix, exact coordinates, description, and report date.
- **Report a hazard** requires a current GPS fix and a backend-supported type. It posts a multipart form to `POST /api/hazards`; a photo is optional.
- **Walking route** accepts start and destination as `latitude, longitude`, calls `GET /api/route`, and displays returned distance, duration, alternatives, and active reports within 25 m of the selected route. It explicitly warns that reports may be incomplete and does not guarantee safety.

## API reference

| API | Purpose |
| --- | --- |
| `GET /api/health` | Backend connection check |
| `GET /api/hazards/categories` | Supported hazard categories |
| `GET /api/hazards/nearby?latitude=…&longitude=…&radius=…` | Active reports sorted by calculated Haversine distance |
| `POST /api/hazards` | JSON or multipart community report, including optional photo and severity |
| `GET /api/route?start_lat=…&start_lon=…&end_lat=…&end_lon=…` | OSM foot-route alternatives scored against active reports |

The additive SQLite migration adds nullable `severity` and `photo_filename` fields. Existing rows remain intact and keep unknown severity as `NULL`. Uploaded photos are stored in `backend/uploads/` by default.

## Current limits

- Physical phone GPS and permission prompts need a real Android device or a correctly configured emulator; they cannot be exercised by the desktop API tests.
- The checked-in SQLite database currently has no hazard rows. Nearby queries against it correctly return an empty list until genuine reports are added.
- The foot-routing provider is a public best-effort service. Routing can be unavailable, and report coverage does not establish that a route is safe.
- Existing reports without severity remain **not recorded**. No severity is inferred or fabricated for those rows.
