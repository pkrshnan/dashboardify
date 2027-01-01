export interface LatLng {
  latitude: number;
  longitude: number;
}

export interface Place extends LatLng {
  name: string;
  address: string;
}

export interface PlaceSearch {
  search(query: string, near?: LatLng): Promise<Place[]>;
}

export class PlacesUnavailable extends Error {}

export function mapsUrl(name: string, at?: LatLng): string {
  const url = new URL("https://maps.apple.com/");
  url.searchParams.set("q", name);
  if (at) {
    url.searchParams.set("ll", `${at.latitude},${at.longitude}`);
  }
  return url.href;
}
