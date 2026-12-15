(function () {
  const params = new URLSearchParams(window.location.search);
  const initialLat = Number(params.get("lat"));
  const initialLon = Number(params.get("lon"));
  const hasInitialLocation = Number.isFinite(initialLat) && Number.isFinite(initialLon) &&
    initialLat >= -90 && initialLat <= 90 && initialLon >= -180 && initialLon <= 180;
  const map = L.map("map").setView(hasInitialLocation ? [initialLat, initialLon] : [20, 0], hasInitialLocation ? 15 : 2);

  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
  }).addTo(map);

  const hazardLayer = L.layerGroup().addTo(map);
  const routeLayer = L.geoJSON(null, { style: { color: "#38bdf8", weight: 6, opacity: 0.9 } }).addTo(map);
  let userMarker = null;
  let searchCircle = null;
  let currentUserLocation = hasInitialLocation ? { lat: initialLat, lon: initialLon } : null;
  let radiusValue = params.get("radius") || "500";
  const filterSpecified = params.has("types");
  let selectedTypes = new Set((params.get("types") || "").split(",").filter(Boolean));
  const allTypes = new Map();

  const statusBox = document.getElementById("status-box");
  const hazardListEl = document.getElementById("hazard-list");
  const hazardCountEl = document.getElementById("hazard-count");
  const radiusSelect = document.getElementById("radius-select");
  const locateBtn = document.getElementById("locate-btn");
  const refreshBtn = document.getElementById("refresh-btn");
  const categoryFiltersEl = document.getElementById("category-filters");
  const categoryLegendEl = document.getElementById("category-legend");

  const CATEGORY_COLORS = {
    open_manhole: "#ef4444",
    broken_sidewalk: "#f97316",
    construction_barrier: "#f59e0b",
    parked_two_wheeler: "#a855f7",
    parked_motorcycle_scooter: "#a855f7",
    roadside_obstacle: "#0ea5e9",
    pedestrian_path_obstacle: "#22d3ee",
    other_obstacle: "#94a3b8",
  };
  const SEVERITY_COLORS = { LOW: "#34d399", MEDIUM: "#fbbf24", HIGH: "#f87171" };

  if (radiusSelect) radiusSelect.value = radiusValue;
  function setStatus(message) { if (statusBox) statusBox.textContent = message; }
  function formatLabel(type) { return String(type || "obstacle").replace(/_/g, " "); }
  function escapeHtml(value) {
    return String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;")
      .replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  function getMarkerColor(type) { return CATEGORY_COLORS[type] || "#94a3b8"; }
  function updateUserPosition(lat, lon, radius) {
    if (userMarker) map.removeLayer(userMarker);
    if (searchCircle) map.removeLayer(searchCircle);
    userMarker = L.circleMarker([lat, lon], {
      radius: 9, color: "#ffffff", weight: 3, fillColor: "#2563eb", fillOpacity: 1,
    }).addTo(map).bindPopup("<strong>Your current GPS location</strong>");
    if (radius !== "all") {
      searchCircle = L.circle([lat, lon], {
        radius: Number(radius), color: "#38bdf8", weight: 2,
        fillColor: "#38bdf8", fillOpacity: 0.08,
      }).addTo(map);
    }
  }

  function renderCategoryControls(categories) {
    allTypes.clear();
    if (categoryFiltersEl) categoryFiltersEl.replaceChildren();
    if (categoryLegendEl) categoryLegendEl.replaceChildren();
    categories.forEach((category) => {
      allTypes.set(category.id, category.name);
      if (!filterSpecified) selectedTypes.add(category.id);
      const color = getMarkerColor(category.id);
      if (categoryFiltersEl) {
        const label = document.createElement("label");
        label.className = "category-filter-row";
        const input = document.createElement("input");
        input.type = "checkbox";
        input.checked = selectedTypes.has(category.id);
        input.value = category.id;
        input.addEventListener("change", () => {
          if (input.checked) selectedTypes.add(category.id);
          else selectedTypes.delete(category.id);
          fetchHazards();
        });
        const text = document.createElement("span");
        text.textContent = category.name;
        label.append(input, text);
        categoryFiltersEl.appendChild(label);
      }
      if (categoryLegendEl) {
        const item = document.createElement("li");
        const dot = document.createElement("span");
        dot.className = "dot";
        dot.style.backgroundColor = color;
        item.append(dot, document.createTextNode(category.name));
        categoryLegendEl.appendChild(item);
      }
    });
  }

  async function loadCategories() {
    const response = await fetch("/api/hazards/categories");
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || `HTTP ${response.status}`);
    renderCategoryControls(payload.categories || []);
  }

  function hazardPopup(hazard) {
    const severity = hazard.severity || "Not recorded";
    const distance = typeof hazard.distance_meters === "number"
      ? `${Math.round(hazard.distance_meters)} m from you` : "Distance unavailable";
    const when = hazard.reported_at ? new Date(hazard.reported_at).toLocaleString() : "Not recorded";
    return `<div class="hazard-detail"><strong>${escapeHtml(allTypes.get(hazard.hazard_type) || formatLabel(hazard.hazard_type))}</strong><br/>
      Severity: ${escapeHtml(severity)}<br/>${escapeHtml(distance)}<br/>
      Coordinates: ${Number(hazard.latitude).toFixed(6)}, ${Number(hazard.longitude).toFixed(6)}<br/>
      Description: ${escapeHtml(hazard.description || "No description provided")}<br/>
      Reported: ${escapeHtml(when)}</div>`;
  }

  function renderHazards(hazards) {
    hazardLayer.clearLayers();
    if (hazardListEl) hazardListEl.replaceChildren();
    const visible = hazards.filter((hazard) => selectedTypes.has(hazard.hazard_type));
    if (hazardCountEl) hazardCountEl.textContent = String(visible.length);
    visible.forEach((hazard) => {
      const severity = String(hazard.severity || "").toUpperCase();
      const marker = L.circleMarker([hazard.latitude, hazard.longitude], {
        radius: 10, color: SEVERITY_COLORS[severity] || "#9fb6d4", weight: 3,
        fillColor: getMarkerColor(hazard.hazard_type), fillOpacity: 0.95,
      }).addTo(hazardLayer).bindPopup(hazardPopup(hazard));
      marker.options.hazardId = hazard.id;
      if (hazardListEl) {
        const li = document.createElement("li");
        li.className = "hazard-item";
        const title = document.createElement("div");
        title.className = "hazard-item-title";
        const distance = typeof hazard.distance_meters === "number"
          ? ` • ${Math.round(hazard.distance_meters)} m` : "";
        title.textContent = `${allTypes.get(hazard.hazard_type) || formatLabel(hazard.hazard_type)}${distance}`;
        const meta = document.createElement("div");
        meta.className = "hazard-item-meta";
        meta.textContent = `Severity: ${hazard.severity || "Not recorded"} • ${hazard.reported_at ? new Date(hazard.reported_at).toLocaleString() : "Date not recorded"}`;
        const description = document.createElement("div");
        description.className = "hazard-item-meta";
        description.textContent = hazard.description || "No description provided";
        li.append(title, meta, description);
        li.addEventListener("click", () => { map.setView([hazard.latitude, hazard.longitude], 18); marker.openPopup(); });
        hazardListEl.appendChild(li);
      }
    });
    if (visible.length === 0 && hazardListEl) {
      const empty = document.createElement("li");
      empty.className = "hazard-item";
      empty.textContent = hazards.length ? "No hazards match the selected categories." : "No active hazards found in this search area.";
      hazardListEl.appendChild(empty);
    }
  }

  async function fetchHazards() {
    const selectedRadius = radiusSelect ? radiusSelect.value : radiusValue;
    radiusValue = selectedRadius;
    if (selectedRadius !== "all" && !currentUserLocation) {
      hazardLayer.clearLayers();
      if (hazardListEl) hazardListEl.replaceChildren();
      if (hazardCountEl) hazardCountEl.textContent = "0";
      setStatus("Waiting for a current GPS location. Start a GPS search in the app, or choose Show All Hazards to inspect active reports.");
      return;
    }
    let url = "/api/hazards?status=active";
    if (currentUserLocation && selectedRadius !== "all") {
      const { lat, lon } = currentUserLocation;
      updateUserPosition(lat, lon, selectedRadius);
      url = `/api/hazards/nearby?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}&radius=${encodeURIComponent(selectedRadius)}`;
    }
    setStatus("Refreshing active hazard reports from the backend...");
    try {
      const response = await fetch(url);
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || `HTTP ${response.status}`);
      const hazards = payload.hazards || [];
      renderHazards(hazards);
      if (!currentUserLocation && hazards.length) map.setView([hazards[0].latitude, hazards[0].longitude], 16);
      setStatus(currentUserLocation && selectedRadius !== "all"
        ? `Showing ${document.getElementById("hazard-count").textContent} of ${payload.count ?? hazards.length} nearby active report(s) within ${selectedRadius} m.`
        : `Showing ${document.getElementById("hazard-count").textContent} active report(s) from the backend.`);
    } catch (error) {
      setStatus(`Backend/API error: ${error instanceof Error ? error.message : "Unable to load hazard reports."}`);
    }
  }

  function locateUser() {
    if (!navigator.geolocation) {
      setStatus("GPS is unavailable in this browser. Nearby search is disabled until a location is available.");
      currentUserLocation = null;
      fetchHazards();
      return;
    }
    setStatus("Requesting current GPS coordinates...");
    navigator.geolocation.getCurrentPosition((position) => {
      currentUserLocation = { lat: position.coords.latitude, lon: position.coords.longitude };
      map.setView([currentUserLocation.lat, currentUserLocation.lon], 16);
      fetchHazards();
    }, (error) => {
      currentUserLocation = null;
      const reason = error.code === 1 ? "GPS permission denied" : error.code === 2 ? "Location unavailable" : "GPS request timed out";
      setStatus(`${reason}. Nearby search is disabled. Choose Show All Hazards only if you want to inspect unfiltered active reports.`);
      fetchHazards();
    }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 10000 });
  }

  window.updateAccessibilityMap = function (settings) {
    if (settings && Object.prototype.hasOwnProperty.call(settings, "location")) {
      if (settings.location && Number.isFinite(settings.location.latitude) && Number.isFinite(settings.location.longitude)) {
        currentUserLocation = { lat: settings.location.latitude, lon: settings.location.longitude };
        if (settings.center) map.setView([currentUserLocation.lat, currentUserLocation.lon], 16);
        updateUserPosition(currentUserLocation.lat, currentUserLocation.lon, radiusValue);
      } else {
        currentUserLocation = null;
        if (userMarker) map.removeLayer(userMarker);
        if (searchCircle) map.removeLayer(searchCircle);
        userMarker = null;
        searchCircle = null;
      }
    }
    if (settings && settings.radius) {
      radiusValue = String(settings.radius);
      if (radiusSelect) radiusSelect.value = radiusValue;
    }
    if (settings && Array.isArray(settings.types)) {
      selectedTypes = new Set(settings.types);
      if (categoryFiltersEl) categoryFiltersEl.querySelectorAll("input").forEach((input) => { input.checked = selectedTypes.has(input.value); });
    }
    if (settings && settings.status) setStatus(settings.status);
    fetchHazards();
  };

  window.focusHazard = function (id) {
    const marker = hazardLayer.getLayers().find((item) => String(item.options.hazardId) === String(id));
    if (marker) { map.setView(marker.getLatLng(), 18); marker.openPopup(); }
  };

  window.updateRoute = function (geometry) {
    routeLayer.clearLayers();
    if (!geometry || !geometry.coordinates) return;
    routeLayer.addData(geometry);
    const bounds = routeLayer.getBounds();
    if (bounds.isValid()) map.fitBounds(bounds.pad(0.12));
  };

  if (radiusSelect) radiusSelect.addEventListener("change", fetchHazards);
  if (locateBtn) locateBtn.addEventListener("click", locateUser);
  if (refreshBtn) refreshBtn.addEventListener("click", fetchHazards);

  loadCategories().then(fetchHazards).catch((error) => {
    setStatus(`Backend/API error while loading categories: ${error instanceof Error ? error.message : "Unable to load"}`);
  });
})();
