export async function reverseGeocode(lat, lng) {
  try {
    const response = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=10&addressdetails=1`, {
      headers: {
        'Accept-Language': 'pt-BR'
      }
    });
    const data = await response.json();
    
    if (data && data.address) {
      const city = data.address.city || data.address.town || data.address.village || data.address.municipality || '';
      const state = data.address.state || '';
      return { city, state };
    }
  } catch (err) {
    console.error("Erro no geocoding reverse:", err);
  }
  return null;
}

export async function forwardGeocode(city, state) {
  try {
    const query = encodeURIComponent(`${city}, ${state}, Brasil`);
    const response = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${query}&limit=1`, {
      headers: {
        'Accept-Language': 'pt-BR'
      }
    });
    const data = await response.json();
    
    if (data && data.length > 0) {
      return { 
        latitude: parseFloat(data[0].lat), 
        longitude: parseFloat(data[0].lon) 
      };
    }
  } catch (err) {
    console.error("Erro no geocoding forward:", err);
  }
  return null;
}
