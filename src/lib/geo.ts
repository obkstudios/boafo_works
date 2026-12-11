export interface LatLng { latitude: number; longitude: number }

export function getCurrentPosition(): Promise<LatLng> {
  return new Promise((resolve, reject) => {
    if (!("geolocation" in navigator)) return reject(new Error("Location is not available on this device"));
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ latitude: pos.coords.latitude, longitude: pos.coords.longitude }),
      (err) =>
        reject(new Error(err.code === err.PERMISSION_DENIED
          ? "Location permission was denied. Choose your area from the list instead."
          : "Could not get your location. Choose your area from the list instead.")),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 },
    );
  });
}

/** Fallback when GPS is off or denied: approximate centre of common areas. */
export const AREAS: { name: string; latitude: number; longitude: number }[] = [
  { name: "Tema Community 1", latitude: 5.6698, longitude: -0.0166 },
  { name: "Tema Community 2", latitude: 5.6633, longitude: -0.0090 },
  { name: "Tema Community 5", latitude: 5.6457, longitude: -0.0109 },
  { name: "Tema Community 11", latitude: 5.6531, longitude: -0.0006 },
  { name: "Tema Community 25", latitude: 5.7347, longitude: -0.0208 },
  { name: "Sakumono", latitude: 5.6197, longitude: -0.0547 },
  { name: "Lashibi", latitude: 5.6334, longitude: -0.0558 },
  { name: "Spintex", latitude: 5.6372, longitude: -0.1003 },
  { name: "East Legon", latitude: 5.6366, longitude: -0.1615 },
  { name: "Airport Residential", latitude: 5.6037, longitude: -0.1780 },
  { name: "Cantonments", latitude: 5.5800, longitude: -0.1700 },
  { name: "Osu", latitude: 5.5560, longitude: -0.1820 },
  { name: "Labone", latitude: 5.5660, longitude: -0.1700 },
  { name: "Madina", latitude: 5.6685, longitude: -0.1658 },
  { name: "Adenta", latitude: 5.7053, longitude: -0.1666 },
  { name: "Teshie", latitude: 5.5833, longitude: -0.1000 },
  { name: "Nungua", latitude: 5.6010, longitude: -0.0790 },
  { name: "Dansoman", latitude: 5.5536, longitude: -0.2618 },
  { name: "Achimota", latitude: 5.6138, longitude: -0.2275 },
  { name: "Dzorwulu", latitude: 5.6060, longitude: -0.1990 },
  { name: "Haatso", latitude: 5.6702, longitude: -0.2000 },
  { name: "Kasoa", latitude: 5.5340, longitude: -0.4166 },
];

export function mapsLink(lat: number, lng: number): string {
  return `https://www.google.com/maps?q=${lat},${lng}`;
}
