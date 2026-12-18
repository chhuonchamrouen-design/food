document.addEventListener("DOMContentLoaded", () => {
  // Save delivery details and continue only when the cart and address are valid.
  const continueButton = document.getElementById("continue-to-payment");
  if (continueButton) {
    continueButton.addEventListener("click", () => {
      const errorMessage = document.getElementById("checkout-error");
      const addressInput = document.getElementById("delivery-address");
      const address = addressInput.value.trim();
      errorMessage.textContent = "";
      if (getCart().length === 0) {
        errorMessage.textContent = "Your cart is empty. Add items before continuing to payment.";
        return;
      }
      if (!address) {
        errorMessage.textContent = "Enter a delivery address before continuing.";
        addressInput.focus();
        return;
      }
      try {
        const selectedTime = document.querySelector('input[name="time"]:checked');
        localStorage.setItem("tastehub_checkout", JSON.stringify({
          address,
          deliveryTime: selectedTime ? selectedTime.value : "ASAP",
          notes: document.getElementById("order-notes").value.trim()
        }));
        window.location.href = "Paymentpage.html";
      } catch (error) {
        console.error("Could not save checkout details:", error);
        errorMessage.textContent = "Checkout details could not be saved. Please try again.";
      }
    });
  }
  const mapElement = document.getElementById("delivery-map");
  const addressInput = document.getElementById("delivery-address");
  const locateButton = document.getElementById("show-address-map");
  const liveLocationButton = document.getElementById("toggle-live-location");
  const status = document.getElementById("map-status");
  if (!mapElement || !addressInput || !locateButton || !liveLocationButton || !status) return;
  // The map depends on Leaflet being loaded by Checkoutpage.html.
  if (!window.L) {
    status.dataset.error = "true";
    status.textContent = "The map could not load. Check your internet connection and reload checkout.";
    return;
  }
  const map = window.L.map(mapElement, { scrollWheelZoom: false }).setView([11.5564, 104.9282], 12);
  window.L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'
  }).addTo(map);
  map.on("dragstart", () => {
    if (liveLocationInitialized) liveMapMoved = true;
  });
  let addressMarker = null;
  let liveMarker = null;
  let accuracyCircle = null;
  let liveWatchId = null;
  let liveLocationInitialized = false;
  let liveMapMoved = false;
  let lastLookupAddress = "";
  let lookupInProgress = false;
  let lastLookupTime = 0;

  // Remove a stale pin when the customer edits the address it represents.
  addressInput.addEventListener("input", () => {
    if (addressInput.value.trim() === lastLookupAddress) return;
    if (addressMarker) {
      map.removeLayer(addressMarker);
      addressMarker = null;
    }
    status.dataset.error = "false";
    status.textContent = "Address changed. Select Show on map to update the location.";
    lastLookupAddress = "";
  });

  async function waitForLookupSlot() {
    // Nominatim requests are spaced out to avoid sending lookups too rapidly.
    const waitMs = 1000 - (Date.now() - lastLookupTime);
    if (waitMs > 0) await new Promise(resolve => setTimeout(resolve, waitMs));
    lastLookupTime = Date.now();
  }
  locateButton.addEventListener("click", async () => {
    const address = addressInput.value.trim();
    if (!address) {
      status.dataset.error = "true";
      status.textContent = "Enter a delivery address first.";
      addressInput.focus();
      return;
    }
    if (lookupInProgress) return;
    lookupInProgress = true;
    locateButton.disabled = true;
    status.dataset.error = "false";
    status.textContent = "Finding this address on the map...";
    try {
      await waitForLookupSlot();
      // Address text is sent to OpenStreetMap Nominatim to find map coordinates.
      const url = new URL("https://nominatim.openstreetmap.org/search");
      url.searchParams.set("format", "jsonv2");
      url.searchParams.set("limit", "1");
      url.searchParams.set("q", address);
      const response = await fetch(url, { headers: { Accept: "application/json" } });
      if (!response.ok) throw new Error(`Address lookup failed (${response.status}). Please try again.`);
      const results = await response.json();
      const result = Array.isArray(results) ? results[0] : null;
      const latitude = result && Number(result.lat);
      const longitude = result && Number(result.lon);
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
        status.textContent = "No matching location found. Try adding your city and country.";
        return;
      }
      const location = [latitude, longitude];
      map.setView(location, 16);
      if (addressMarker) map.removeLayer(addressMarker);
      addressMarker = window.L.marker(location).addTo(map);
      const popup = document.createElement("span");
      popup.textContent = result.display_name || address;
      addressMarker.bindPopup(popup).openPopup();
      lastLookupAddress = address;
      status.textContent = "Address located. Drag the map or zoom in to check the pin.";
    } catch (error) {
      console.error("Could not locate the delivery address:", error);
      status.dataset.error = "true";
      status.textContent = error.message || "Could not locate this address. Please try again.";
    } finally {
      lookupInProgress = false;
      locateButton.disabled = false;
    }
  });
  map.on("click", async event => {
    if (lookupInProgress) {
      status.dataset.error = "false";
      status.textContent = "Please wait for the current address lookup to finish.";
      return;
    }
    lookupInProgress = true;
    status.dataset.error = "false";
    status.textContent = "Finding the delivery address at this map point...";
    try {
      await waitForLookupSlot();
      // Reverse lookup converts the selected map coordinates into an address.
      const url = new URL("https://nominatim.openstreetmap.org/reverse");
      url.searchParams.set("format", "jsonv2");
      url.searchParams.set("lat", String(event.latlng.lat));
      url.searchParams.set("lon", String(event.latlng.lng));
      url.searchParams.set("zoom", "18");
      const response = await fetch(url, { headers: { Accept: "application/json" } });
      if (!response.ok) throw new Error(`Address lookup failed (${response.status}). Please try again.`);
      const result = await response.json();
      const address = result && typeof result.display_name === "string" ? result.display_name.trim() : "";
      if (!address) {
        status.textContent = "No delivery address was found at that point. The current address was not changed.";
        return;
      }
      const location = [event.latlng.lat, event.latlng.lng];
      map.setView(location, Math.max(map.getZoom(), 16));
      if (addressMarker) map.removeLayer(addressMarker);
      addressMarker = window.L.marker(location).addTo(map);
      const popup = document.createElement("span");
      popup.textContent = address;
      addressMarker.bindPopup(popup).openPopup();
      addressInput.value = address;
      lastLookupAddress = address;
      status.textContent = "Delivery address selected from the map. You can edit it above.";
    } catch (error) {
      console.error("Could not find an address for the selected map point:", error);
      status.dataset.error = "true";
      status.textContent = error.message || "Could not find an address for that map point. Please try again.";
    } finally {
      lookupInProgress = false;
    }
  });

  function stopLiveLocation(message) {
    // Stop browser location updates and restore the location button state.
    if (liveWatchId !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(liveWatchId);
    }
    liveWatchId = null;
    liveLocationButton.disabled = false;
    liveLocationButton.textContent = "Use my live location";
    liveLocationButton.setAttribute("aria-pressed", "false");
    liveLocationInitialized = false;
    if (message) status.textContent = message;
  }

  liveLocationButton.addEventListener("click", () => {
    if (liveWatchId !== null) {
      stopLiveLocation("Live location stopped. The last pin remains on the map.");
      return;
    }
    if (!navigator.geolocation) {
      status.dataset.error = "true";
      status.textContent = "Live location is unavailable. Use a secure connection and a browser that supports location.";
      return;
    }

    liveLocationButton.disabled = true;
    liveLocationButton.textContent = "Waiting for location...";
    liveLocationInitialized = false;
    liveMapMoved = false;
    status.dataset.error = "false";
    status.textContent = "Waiting for browser location permission...";

    try {
      // watchPosition keeps the marker updated until tracking is stopped.
      liveLocationButton.disabled = false;
      liveLocationButton.textContent = "Stop live location";
      liveLocationButton.setAttribute("aria-pressed", "true");
      liveWatchId = navigator.geolocation.watchPosition(position => {
        const latitude = Number(position.coords.latitude);
        const longitude = Number(position.coords.longitude);
        if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
          stopLiveLocation("Your device returned an invalid location. Please try again.");
          status.dataset.error = "true";
          return;
        }

        const location = [latitude, longitude];
        const accuracy = Math.max(Number(position.coords.accuracy) || 0, 1);
        if (!liveMarker) {
          // The blue marker shows the device position; the circle shows its accuracy.
          liveMarker = window.L.circleMarker(location, {
            radius: 9,
            color: "#fff",
            weight: 3,
            fillColor: "#1677ff",
            fillOpacity: 1
          }).addTo(map);
          const popup = document.createElement("span");
          popup.textContent = "Your live location";
          liveMarker.bindPopup(popup);
        } else {
          liveMarker.setLatLng(location);
        }

        if (!accuracyCircle) {
          accuracyCircle = window.L.circle(location, {
            radius: accuracy,
            color: "#1677ff",
            weight: 1,
            fillColor: "#1677ff",
            fillOpacity: 0.12
          }).addTo(map);
        } else {
          accuracyCircle.setLatLng(location);
          accuracyCircle.setRadius(accuracy);
        }

        if (!liveLocationInitialized) {
          // Center on the first fix; after that, follow only until the user drags the map.
          map.setView(location, 16);
          liveLocationInitialized = true;
          status.textContent = `Live location is on. The blue pin follows your device (about ${Math.round(accuracy)} m accuracy).`;
        } else if (!liveMapMoved) {
          map.panTo(location, { animate: true, duration: 0.25 });
        }
        liveLocationButton.disabled = false;
        liveLocationButton.textContent = "Stop live location";
        liveLocationButton.setAttribute("aria-pressed", "true");
      }, error => {
        const messages = {
          1: "Location permission was denied. Allow location access in your browser settings to use live location.",
          2: "Your location is unavailable right now. Try again when your device has a better signal.",
          3: "Location lookup timed out. Please try again."
        };
        console.warn("Live location could not be read:", error.message);
        stopLiveLocation(messages[error.code] || "Could not access your live location. Please try again.");
        status.dataset.error = "true";
      }, {
        enableHighAccuracy: true,
        maximumAge: 5000,
        timeout: 15000
      });
    } catch (error) {
      console.error("Could not start live location:", error);
      stopLiveLocation("Could not start live location. Please try again.");
      status.dataset.error = "true";
    }
  });

  
  window.addEventListener("pagehide", () => {
    // Release the browser's location watch when navigating away.
    if (liveWatchId !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(liveWatchId);
      liveWatchId = null;
    }
  });
});
