// Nome do estado -> sigla. O campo Estado e a API do IBGE usam a sigla.
const UF_BY_NAME = {
  'acre': 'AC', 'alagoas': 'AL', 'amapa': 'AP', 'amazonas': 'AM', 'bahia': 'BA', 'ceara': 'CE',
  'distrito federal': 'DF', 'espirito santo': 'ES', 'goias': 'GO', 'maranhao': 'MA', 'mato grosso': 'MT',
  'mato grosso do sul': 'MS', 'minas gerais': 'MG', 'para': 'PA', 'paraiba': 'PB', 'parana': 'PR',
  'pernambuco': 'PE', 'piaui': 'PI', 'rio de janeiro': 'RJ', 'rio grande do norte': 'RN',
  'rio grande do sul': 'RS', 'rondonia': 'RO', 'roraima': 'RR', 'santa catarina': 'SC',
  'sao paulo': 'SP', 'sergipe': 'SE', 'tocantins': 'TO',
};
const UFS = new Set(Object.values(UF_BY_NAME));

const plain = (str) => (str || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();

/** Sigla da UF a partir de sigla ou nome ("SP", "São Paulo", "sao paulo"). '' se não reconhecer. */
export function toUF(value) {
  if (!value) return '';
  const upper = String(value).trim().toUpperCase();
  if (UFS.has(upper)) return upper;
  return UF_BY_NAME[plain(value)] || '';
}

/** Cidade e sigla do estado para as coordenadas (fora do Brasil, state fica ''). */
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
      // "BR-SP" vem pronto no endereço; o nome do estado fica de reserva
      const iso = data.address['ISO3166-2-lvl4'] || '';
      const state = iso.startsWith('BR-') ? iso.slice(3) : toUF(data.address.state);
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
