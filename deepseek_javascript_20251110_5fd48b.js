const apiKey = "W1S6zYxW04QD9ShOWOMZnFVnKnyxcjkL";
const token = "wLQHYMSz2QYSR589VqZbzMGTyC5-4p0Gvtebgw7-";
const tableUrl = "https://nocodb.puzzlebot.top/api/v2/tables/mn15zqyrzy95xtp/records";

const map = L.map('map').setView([61.254051, 73.396197], 12);

L.tileLayer(`https://api.tomtom.com/map/1/tile/basic/night/{z}/{x}/{y}.png?key=${apiKey}&tileSize=512`, {
    attribution: '© TomTom',
    maxZoom: 22,
    tileSize: 512,
    zoomOffset: -1
}).addTo(map);

const userIcon = "https://s.iimg.su/s/05/g0ZCjImxaKBC4uPDaihc7JmlMdC1cz3mYWzX09to.png";
const dpsIcon = "https://iimg.su/s/10/gzY7ffNxjw9oYKMLZ5roJNniXMry1GRpGnbCHtwV.gif";
const idNameIcon = "https://iimg.su/s/10/gReB0ufxR0dzzsmg4Y09E2RAHpt1IvmUPR0AyPaV.png";
const popupIcon = "https://iimg.su/s/20/gAVLBWCxVnvIUMz9ynbUbanhNSZljD6AOKod42GV.gif";
let userMarker = null;
let otherMarkers = [];
const proximityThreshold = 500;

let activeProximityNotification = null;
let notificationTimer = null;
let notificationConfirmed = false;

let soundEnabled = false;
let dpsProximityAudio = null;
let dpsAddedAudio = null;

let allMarkers = [];
let currentSearchId = "";

let currentRoutes = [];

let closestDpsMarker = null;
let closestDpsDistance = Infinity;

let currentDpsMarker = null;

// Переменные для навигатора
let currentRoute = null;
let destinationMarker = null;
let routeCoordinates = [];
let autocompleteTimeout = null;

// Функции для навигатора
function showNavigator() {
    document.getElementById('navigatorContainer').style.display = 'block';
    document.getElementById('navigatorInput').focus();
}

function hideNavigator() {
    document.getElementById('navigatorContainer').style.display = 'none';
    document.getElementById('navigatorSuggestions').style.display = 'none';
    document.getElementById('navigatorInput').value = '';
}

function fetchAutocompleteSuggestions(query) {
    if (!query || query.length < 3) {
        document.getElementById('navigatorSuggestions').style.display = 'none';
        return;
    }

    const url = `https://api.tomtom.com/search/2/autocomplete/${encodeURIComponent(query)}.json?key=${apiKey}&language=ru-RU&limit=5`;
    
    fetch(url)
        .then(response => response.json())
        .then(data => {
            displayAutocompleteSuggestions(data.results);
        })
        .catch(error => {
            console.error('Ошибка автозаполнения:', error);
        });
}

function displayAutocompleteSuggestions(results) {
    const suggestionsContainer = document.getElementById('navigatorSuggestions');
    suggestionsContainer.innerHTML = '';
    
    if (!results || results.length === 0) {
        suggestionsContainer.style.display = 'none';
        return;
    }
    
    results.forEach(result => {
        const suggestionItem = document.createElement('div');
        suggestionItem.className = 'suggestion-item';
        
        // Извлекаем информацию о месте из сегментов
        let name = '';
        let address = '';
        
        if (result.segments) {
            result.segments.forEach(segment => {
                if (segment.type === 'brand' || segment.type === 'category') {
                    name = segment.value;
                } else if (segment.type === 'plain text') {
                    address = segment.value;
                }
            });
        }
        
        if (!name) {
            name = 'Место';
        }
        
        suggestionItem.innerHTML = `
            <div class="suggestion-name">${name}</div>
            <div class="suggestion-address">${address || 'Адрес не указан'}</div>
        `;
        
        suggestionItem.addEventListener('click', () => {
            document.getElementById('navigatorInput').value = name;
            suggestionsContainer.style.display = 'none';
        });
        
        suggestionsContainer.appendChild(suggestionItem);
    });
    
    suggestionsContainer.style.display = 'block';
}

function searchLocation(query) {
    if (!query) return;
    
    const url = `https://api.tomtom.com/search/2/search/${encodeURIComponent(query)}.json?key=${apiKey}&language=ru-RU&limit=1`;
    
    fetch(url)
        .then(response => response.json())
        .then(data => {
            if (data.results && data.results.length > 0) {
                const result = data.results[0];
                const position = result.position;
                
                // Устанавливаем маркер назначения
                if (destinationMarker) {
                    map.removeLayer(destinationMarker);
                }
                
                destinationMarker = L.marker([position.lat, position.lon])
                    .addTo(map)
                    .bindPopup(`<b>${result.poi ? result.poi.name : 'Место'}</b><br>${result.address ? result.address.freeformAddress : ''}`)
                    .openPopup();
                
                // Строим маршрут, если определена геолокация пользователя
                if (userMarker) {
                    calculateRoute(userMarker.getLatLng(), [position.lat, position.lon]);
                }
                
                // Центрируем карту на месте назначения
                map.setView([position.lat, position.lon], 14);
                
                hideNavigator();
            } else {
                showCenterNotification("Место не найдено", "Ошибка");
            }
        })
        .catch(error => {
            console.error('Ошибка поиска:', error);
            showCenterNotification("Ошибка поиска", "Ошибка");
        });
}

function calculateRoute(start, end) {
    // Очищаем предыдущий маршрут
    if (currentRoute) {
        map.removeLayer(currentRoute);
    }
    
    const waypoints = `${start.lat},${start.lng}:${end[0]},${end[1]}`;
    const url = `https://api.tomtom.com/routing/1/calculateRoute/${waypoints}/json?key=${apiKey}&travelMode=car&routeType=fastest`;
    
    fetch(url)
        .then(response => response.json())
        .then(data => {
            if (data.routes && data.routes.length > 0) {
                const route = data.routes[0];
                routeCoordinates = route.legs[0].points.map(point => [
                    point.latitude,
                    point.longitude
                ]);
                
                // Отображаем маршрут на карте
                currentRoute = L.polyline(routeCoordinates, {
                    color: '#4CAF50',
                    weight: 4,
                    opacity: 0.7,
                    dashArray: '10, 10',
                    lineJoin: 'round'
                }).addTo(map);
                
                // Показываем информацию о маршруте
                const summary = route.summary;
                const distance = (summary.lengthInMeters / 1000).toFixed(1);
                const time = Math.round(summary.travelTimeInSeconds / 60);
                
                showCenterNotification(`Маршрут построен: ${distance} км, ${time} мин`, "Навигатор");
            }
        })
        .catch(error => {
            console.error('Ошибка построения маршрута:', error);
            showCenterNotification("Ошибка построения маршрута", "Ошибка");
        });
}

function clearRoute() {
    if (currentRoute) {
        map.removeLayer(currentRoute);
        currentRoute = null;
    }
    
    if (destinationMarker) {
        map.removeLayer(destinationMarker);
        destinationMarker = null;
    }
    
    routeCoordinates = [];
}

// Остальные функции
function generateDpsId() {
    return 'DPS_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
}

function playDpsProximitySound() {
    if (!soundEnabled) return;
    
    if (!dpsProximityAudio) {
        dpsProximityAudio = new Audio("http://huawei14001a-svg.github.io/soundsNEW/Kaaraudio.mp3");
    }
    
    dpsProximityAudio.currentTime = 0;
    dpsProximityAudio.play().catch(e => console.log("Ошибка воспроизведения звука:", e));
}

function playDpsAddedSound() {
    if (!soundEnabled) return;
    
    if (!dpsAddedAudio) {
        dpsAddedAudio = new Audio("https://huawei14001a-svg.github.io/metkadobavlena/copy_18243399-C03A-47D7-B054-2AEA295C1124.mp3");
    }
    
    dpsAddedAudio.currentTime = 0;
    dpsAddedAudio.play().catch(e => console.log("Ошибка воспроизведения звука:", e));
}

function showSoundPermissionModal() {
    const modal = document.getElementById('soundPermissionModal');
    modal.style.display = 'flex';
    
    document.querySelector('.sound-btn.yes').onclick = function() {
        soundEnabled = true;
        modal.style.display = 'none';
        
        dpsProximityAudio = new Audio("http://huawei14001a-svg.github.io/soundsNEW/Kaaraudio.mp3");
        dpsAddedAudio = new Audio("https://huawei14001a-svg.github.io/metkadobavlena/copy_18243399-C03A-47D7-B054-2AEA295C1124.mp3");
        dpsProximityAudio.load();
        dpsAddedAudio.load();
    };
    
    document.querySelector('.sound-btn.no').onclick = function() {
        soundEnabled = false;
        modal.style.display = 'none';
    };
}

function showConfirmDpsModal() {
    const modal = document.getElementById('confirmDpsModal');
    modal.style.display = 'flex';
    
    document.querySelector('#confirmDpsModal .confirm-btn.yes').onclick = function() {
        modal.style.display = 'none';
        addDpsToDatabase();
    };
    
    document.querySelector('#confirmDpsModal .confirm-btn.no').onclick = function() {
        modal.style.display = 'none';
    };
}

function addDpsToDatabase() {
    if (!userMarker) {
        alert("Геолокация не определена!");
        return;
    }
    
    const latlng = userMarker.getLatLng();
    const dpsId = generateDpsId();
    const dpsData = {
        lat: latlng.lat,
        lng: latlng.lng,
        pic: dpsIcon,
        name: "ДПС",
        id_dps: dpsId,
        podtverdili: 0,
        otklonili: 0
    };
    
    fetch(tableUrl, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'xc-token': token
        },
        body: JSON.stringify(dpsData)
    })
    .then(response => {
        if (!response.ok) {
            throw new Error('Ошибка сети');
        }
        return response.json();
    })
    .then(data => {
        showCenterNotification("ДПС успешно добавлено!", "Успех");
        playDpsAddedSound();
        
        const markerImageUrl = dpsData.pic;
        const randomRotation = getRandomRotation();
        const customIcon = createCustomIcon(markerImageUrl, false, randomRotation);
        
        const leafletMarker = L.marker([dpsData.lat, dpsData.lng], { icon: customIcon })
            .addTo(map)
            .on('click', function(e) {
                e.originalEvent.stopPropagation();
                
                document.getElementById('centerNotification').classList.remove('active');
                document.getElementById('markerPopup').classList.remove('active');
                
                showDpsConfirmPopup(dpsData);
            });
        
        const markerId = dpsData.id_dps;
        otherMarkers.push({ 
            lat: dpsData.lat, 
            lng: dpsData.lng, 
            name: dpsData.name,
            id_name: "",
            id_dps: dpsData.id_dps,
            podtverdili: dpsData.podtverdili,
            otklonili: dpsData.otklonili,
            rotation: randomRotation,
            id: markerId
        });
        
        allMarkers.push({
            leafletMarker: leafletMarker,
            data: {
                lat: dpsData.lat, 
                lng: dpsData.lng, 
                name: dpsData.name,
                id_name: "",
                id_dps: dpsData.id_dps,
                podtverdili: dpsData.podtverdili,
                otklonili: dpsData.otklonili,
                rotation: randomRotation,
                id: markerId
            }
        });
        
        if (currentSearchId) {
            filterMarkersById(currentSearchId);
        }
    })
    .catch(error => {
        console.error("Ошибка добавления ДПС:", error);
        showCenterNotification("Ошибка при добавлении ДПС", "Ошибка");
    });
}

function showDpsConfirmPopup(markerData) {
    currentDpsMarker = markerData;
    const popup = document.getElementById('dpsConfirmPopup');
    const confirmCount = document.getElementById('confirmCount');
    
    confirmCount.textContent = markerData.podtverdili || 0;
    popup.classList.add('active');
}

function updateDpsConfirmation(markerId, field, currentValue) {
    const newValue = (currentValue || 0) + 1;
    
    fetch(`${tableUrl}?where=(id_dps,eq,${markerId})`, {
        headers: { "xc-token": token }
    })
    .then(res => res.json())
    .then(data => {
        if (data.list && data.list.length > 0) {
            const record = data.list[0];
            const updateData = {};
            updateData[field] = newValue;
            
            return fetch(`${tableUrl}/${record.Id}`, {
                method: 'PATCH',
                headers: {
                    'Content-Type': 'application/json',
                    'xc-token': token
                },
                body: JSON.stringify(updateData)
            });
        }
    })
    .then(response => {
        if (response && response.ok) {
            const marker = otherMarkers.find(m => m.id_dps === markerId);
            if (marker) {
                marker[field] = newValue;
            }
            
            const allMarker = allMarkers.find(m => m.data.id_dps === markerId);
            if (allMarker) {
                allMarker.data[field] = newValue;
            }
            
            showCenterNotification(`Голос учтен!`, "Спасибо");
        }
    })
    .catch(error => {
        console.error("Ошибка обновления:", error);
    });
}

function createCustomIcon(url, isUser = false, rotation = 0, gosNomer = '', gosRegion = '', isIdName = false) {
    const size = isUser ? 60 : (isIdName ? 64 : 60);
    const rotationStyle = rotation !== 0 ? `transform: rotate(${rotation}deg);` : '';
    
    const iconClass = isIdName ? 'id-name-icon' : (isUser ? 'user-marker' : 'marker-icon');
    
    const iconAnchor = isUser ? [size/2, size] : [size/2, size/2];
    
    if (gosNomer) {
        return L.divIcon({
            className: 'custom-marker',
            html: `
                <div style="position: relative;">
                    <img src="${url}" class="${iconClass}" style="width: ${size}px; height: ${size}px; ${rotationStyle}">
                    <div class="gos-number-container">
                        <div class="gos-series">${gosNomer}</div>
                        <div class="gos-region-container">
                            <span class="gos-region-number">${gosRegion}</span>
                            <img src="//c.nomerogram.ru/web/images/rus.svg" alt="RU" class="gos-flag">
                        </div>
                    </div>
                </div>
            `,
            iconSize: [size, size],
            iconAnchor: iconAnchor
        });
    }
    
    return L.divIcon({
        className: 'custom-marker',
        html: `<img src="${url}" class="${iconClass}" style="width: ${size}px; height: ${size}px; ${rotationStyle}">`,
        iconSize: [size, size],
        iconAnchor: iconAnchor
    });
}

function getDistanceFromLatLonInMeters(lat1, lon1, lat2, lon2) {
    const R = 6371000;
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;
    const a =
        Math.sin(dLat/2) * Math.sin(dLat/2) +
        Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
        Math.sin(dLon/2) * Math.sin(dLon/2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
    return R * c;
}

function showNotification(message) {
    const notif = document.getElementById('proximityNotification');
    notif.innerText = message;
    notif.style.display = 'flex';
    setTimeout(() => { notif.style.display = 'none'; }, 3000);
}

function showCenterNotification(message, title = "Уведомление") {
    const centerNotif = document.getElementById('centerNotification');
    const titleElement = document.getElementById('centerNotificationTitle');
    const messageElement = document.getElementById('centerNotificationMessage');
    
    titleElement.textContent = title;
    messageElement.textContent = message;
    centerNotif.classList.add('active');
}

function showProximityNotification(distance, markerName) {
    if (notificationTimer) {
        clearTimeout(notificationTimer);
        notificationTimer = null;
    }
    
    notificationConfirmed = false;
    
    const centerNotif = document.getElementById('centerNotification');
    const titleElement = document.getElementById('centerNotificationTitle');
    const messageElement = document.getElementById('centerNotificationMessage');
    
    titleElement.textContent = "ДПС рядом!";
    messageElement.textContent = `Вы находитесь рядом с ДПС! Расстояние: ${Math.round(distance)} метров`;
    centerNotif.classList.add('active');
    
    playDpsProximitySound();
    
    notificationTimer = setTimeout(() => {
        if (!notificationConfirmed) {
            showProximityNotification(distance, markerName);
        }
    }, 60000);
}

function showMarkerPopup(markerData) {
    const popup = document.getElementById('markerPopup');
    const titleElement = document.getElementById('markerPopupTitle');
    const messageElement = document.getElementById('markerPopupMessage');
    
    titleElement.textContent = markerData.name || "ДПС";
    let message = `Координаты: ${markerData.lat.toFixed(6)}, ${markerData.lng.toFixed(6)}`;
    
    if (markerData.gos_nomer) {
        message += `\nГос номер: ${markerData.gos_nomer} ${markerData.gos_region || ''}`;
    }
    
    messageElement.textContent = message;
    popup.classList.add('active');
}

function showSearchResults(matchingMarkers) {
    const resultsContainer = document.getElementById('searchResults');
    resultsContainer.innerHTML = '';
    
    if (matchingMarkers.length === 0) {
        resultsContainer.innerHTML = '<div class="result-item">Метки с таким ID не найдены</div>';
        resultsContainer.style.display = 'block';
        return;
    }
    
    matchingMarkers.forEach(marker => {
        const resultItem = document.createElement('div');
        resultItem.className = 'result-item';
        
        let distanceText = "Неизвестно";
        if (userMarker) {
            const userLatLng = userMarker.getLatLng();
            const distance = getDistanceFromLatLonInMeters(
                userLatLng.lat, userLatLng.lng,
                marker.data.lat, marker.data.lng
            );
            distanceText = `${Math.round(distance)} метров`;
        }
        
        let resultHTML = `
            <div class="result-id">ID: ${marker.data.id_name}</div>
            <div class="result-distance">Расстояние: ${distanceText}</div>
        `;
        
        if (marker.data.gos_nomer) {
            resultHTML += `<div class="result-gos">Гос номер: ${marker.data.gos_nomer} ${marker.data.gos_region || ''}</div>`;
        }
        
        resultItem.innerHTML = resultHTML;
        resultsContainer.appendChild(resultItem);
    });
    
    resultsContainer.style.display = 'block';
}

function getRoute(coords, callback) {
    const waypoints = coords.map(coord => `${coord.lat},${coord.lng}`).join(':');
    const url = `https://api.tomtom.com/routing/1/calculateRoute/${waypoints}/json?key=${apiKey}&travelMode=car&routeType=fastest`;
    
    fetch(url)
        .then(response => response.json())
        .then(data => {
            if (data.routes && data.routes.length > 0) {
                const route = data.routes[0];
                const coordinates = route.legs[0].points.map(point => [
                    point.latitude,
                    point.longitude
                ]);
                callback(coordinates);
            }
        })
        .catch(error => {
            console.error('Ошибка построения маршрута:', error);
            const straightLine = coords.map(coord => [coord.lat, coord.lng]);
            callback(straightLine);
        });
}

function drawRoutesToMarkers(matchingMarkers) {
    clearRoutes();
    
    if (!userMarker) {
        return;
    }
    
    const userLatLng = userMarker.getLatLng();
    
    matchingMarkers.forEach(marker => {
        const routeCoordinates = [
            { lat: userLatLng.lat, lng: userLatLng.lng },
            { lat: marker.data.lat, lng: marker.data.lng }
        ];
        
        getRoute(routeCoordinates, (coordinates) => {
            const route = L.polyline(coordinates, {
                color: '#4CAF50',
                weight: 4,
                opacity: 0.7,
                dashArray: '10, 10',
                lineJoin: 'round'
            }).addTo(map);
            
            currentRoutes.push(route);
        });
    });
}

function clearRoutes() {
    currentRoutes.forEach(route => {
        map.removeLayer(route);
    });
    currentRoutes = [];
}

function checkDpsProximity(lat, lng) {
    let closestMarker = null;
    let minDistance = Infinity;
    
    otherMarkers.forEach(m => {
        if (m.id_name === "comm") return;
        
        const distance = getDistanceFromLatLonInMeters(lat, lng, m.lat, m.lng);
        if (distance < minDistance) {
            minDistance = distance;
            closestMarker = m;
        }
    });
    
    closestDpsMarker = closestMarker;
    closestDpsDistance = minDistance;
    
    if (closestMarker && minDistance <= proximityThreshold) {
        const alertElement = document.getElementById('dpsProximityAlert');
        alertElement.textContent = `Ближайшее ДПС: ${Math.round(minDistance)} м`;
        alertElement.style.display = 'block';
        
        if (activeProximityNotification === closestMarker.id) {
            return;
        }
        
        activeProximityNotification = closestMarker.id;
        
        showProximityNotification(minDistance, closestMarker.name);
    } else {
        document.getElementById('dpsProximityAlert').style.display = 'none';
        
        activeProximityNotification = null;
        notificationConfirmed = true;
        
        if (notificationTimer) {
            clearTimeout(notificationTimer);
            notificationTimer = null;
        }
    }
}

function getRandomRotation() {
    return Math.floor(Math.random() * 0);
}

function filterMarkersById(searchId) {
    currentSearchId = searchId;
    
    allMarkers.forEach(markerObj => {
        map.removeLayer(markerObj.leafletMarker);
    });
    
    if (!searchId) {
        allMarkers.forEach(markerObj => {
            if (!markerObj.data.id_name) {
                markerObj.leafletMarker.addTo(map);
            }
        });
        document.getElementById('searchResults').style.display = 'none';
        clearRoutes();
        return;
    }
    
    const matchingMarkers = allMarkers.filter(markerObj => {
        const markerData = markerObj.data;
        return markerData.id_name && markerData.id_name.toLowerCase().includes(searchId.toLowerCase());
    });
    
    matchingMarkers.forEach(markerObj => {
        markerObj.leafletMarker.addTo(map);
    });
    
    showSearchResults(matchingMarkers);
    
    drawRoutesToMarkers(matchingMarkers);
}

// Инициализация при загрузке страницы
document.addEventListener('DOMContentLoaded', function() {
    // Загрузка маркеров из базы данных
    fetch(tableUrl, { headers: { "xc-token": token } })
    .then(res => res.json())
    .then(data => {
        data.list.forEach(marker => {
            if(marker.lat && marker.lng){
                const isIdName = !!marker.id_name;
                const markerImageUrl = isIdName ? idNameIcon : 
                    (marker.pic && marker.pic.includes('nocodb.puzzlebot.top') ? marker.pic : dpsIcon);
                
                const randomRotation = getRandomRotation();
                
                const customIcon = createCustomIcon(
                    markerImageUrl, 
                    false, 
                    randomRotation, 
                    marker.gos_nomer || '',
                    marker.gos_region || '',
                    isIdName
                );
                
                const leafletMarker = L.marker([marker.lat, marker.lng], { icon: customIcon })
                    .addTo(map)
                    .on('click', function(e) {
                        e.originalEvent.stopPropagation();
                        
                        document.getElementById('centerNotification').classList.remove('active');
                        document.getElementById('markerPopup').classList.remove('active');
                        document.getElementById('dpsConfirmPopup').classList.remove('active');
                        
                        if (marker.id_name === "comm") {
                            showCenterNotification(marker.name, "Комментарий");
                        } else if (marker.id_dps) {
                            showDpsConfirmPopup(marker);
                        } else {
                            showMarkerPopup(marker);
                        }
                    });
                
                const markerId = marker.Id ? marker.Id.toString() : `${marker.lat.toFixed(6)}_${marker.lng.toFixed(6)}`;
                otherMarkers.push({ 
                    lat: marker.lat, 
                    lng: marker.lng, 
                    name: marker.name || "ДПС",
                    id_name: marker.id_name || "",
                    id_dps: marker.id_dps || "",
                    podtverdili: marker.podtverdili || 0,
                    otklonili: marker.otklonili || 0,
                    gos_nomer: marker.gos_nomer || "",
                    gos_region: marker.gos_region || "",
                    rotation: randomRotation,
                    id: markerId
                });
                
                allMarkers.push({
                    leafletMarker: leafletMarker,
                    data: {
                        lat: marker.lat, 
                        lng: marker.lng, 
                        name: marker.name || "ДПС",
                        id_name: marker.id_name || "",
                        id_dps: marker.id_dps || "",
                        podtverdili: marker.podtverdili || 0,
                        otklonili: marker.otklonili || 0,
                        gos_nomer: marker.gos_nomer || "",
                        gos_region: marker.gos_region || "",
                        rotation: randomRotation,
                        id: markerId
                    }
                });
            }
        });
        
        filterMarkersById("");
    })
    .catch(err => console.error("Ошибка загрузки маркеров:", err));

    // Обработчики событий
    document.querySelector('#centerNotification .notification-close').addEventListener('click', function() {
        document.getElementById('centerNotification').classList.remove('active');
        notificationConfirmed = true;
        
        if (notificationTimer) {
            clearTimeout(notificationTimer);
            notificationTimer = null;
        }
    });

    document.querySelector('#markerPopup .popup-close').addEventListener('click', function() {
        document.getElementById('markerPopup').classList.remove('active');
    });

    document.getElementById('dpsConfirmPopup').addEventListener('click', function(e) {
        if (e.target === this) {
            this.classList.remove('active');
        }
    });

    document.getElementById('confirmHereBtn').addEventListener('click', function() {
        if (currentDpsMarker && currentDpsMarker.id_dps) {
            updateDpsConfirmation(currentDpsMarker.id_dps, 'podtverdili', currentDpsMarker.podtverdili);
            document.getElementById('dpsConfirmPopup').classList.remove('active');
        }
    });

    document.getElementById('denyHereBtn').addEventListener('click', function() {
        if (currentDpsMarker && currentDpsMarker.id_dps) {
            updateDpsConfirmation(currentDpsMarker.id_dps, 'otklonili', currentDpsMarker.otklonili);
            document.getElementById('dpsConfirmPopup').classList.remove('active');
        }
    });

    document.addEventListener('click', function(event) {
        const centerNotif = document.getElementById('centerNotification');
        const markerPopup = document.getElementById('markerPopup');
        const dpsConfirmPopup = document.getElementById('dpsConfirmPopup');
        
        if (centerNotif.classList.contains('active') && !centerNotif.contains(event.target)) {
            centerNotif.classList.remove('active');
            notificationConfirmed = true;
            
            if (notificationTimer) {
                clearTimeout(notificationTimer);
                notificationTimer = null;
            }
        }
        
        if (markerPopup.classList.contains('active') && !markerPopup.contains(event.target)) {
            markerPopup.classList.remove('active');
        }
        
        if (dpsConfirmPopup.classList.contains('active') && !dpsConfirmPopup.contains(event.target)) {
            dpsConfirmPopup.classList.remove('active');
        }
    });

    // Обработчики для навигатора
    document.getElementById("navigatorInput").addEventListener("input", function() {
        const query = this.value;
        
        // Очищаем предыдущий таймаут
        if (autocompleteTimeout) {
            clearTimeout(autocompleteTimeout);
        }
        
        // Устанавливаем новый таймаут для запроса автозаполнения
        autocompleteTimeout = setTimeout(() => {
            fetchAutocompleteSuggestions(query);
        }, 300);
    });

    document.getElementById("navigatorSearch").addEventListener("click", function() {
        const query = document.getElementById("navigatorInput").value;
        searchLocation(query);
    });

    document.getElementById("navigatorCancel").addEventListener("click", function() {
        hideNavigator();
        clearRoute();
    });

    document.getElementById("navigatorInput").addEventListener("keypress", function(e) {
        if (e.key === "Enter") {
            const query = this.value;
            searchLocation(query);
        }
    });

    document.getElementById("navigatorButton").addEventListener("click", showNavigator);

    // Остальные обработчики событий
    document.getElementById("geoButton").addEventListener("click", () => {
        if (!navigator.geolocation) { alert("Геолокация не поддерживается вашим браузером."); return; }

        navigator.geolocation.getCurrentPosition(pos => {
            const lat = pos.coords.latitude;
            const lng = pos.coords.longitude;

            if (!userMarker) {
                const customIcon = createCustomIcon(userIcon, true);
                userMarker = L.marker([lat, lng], { icon: customIcon }).addTo(map);
                map.flyTo([lat, lng], 15);
            }

            document.getElementById("addDpsButton").style.display = "block";
            document.getElementById("searchContainer").style.display = "block";
            document.getElementById("navigatorContainer").style.display = "block";
            document.getElementById("navigatorButton").style.display = "block";
            
            showSoundPermissionModal();

            checkDpsProximity(lat, lng);

            navigator.geolocation.watchPosition(pos => {
                const lat = pos.coords.latitude;
                const lng = pos.coords.longitude;
                userMarker.setLatLng([lat, lng]);
                checkDpsProximity(lat, lng);
            }, err => console.error("Ошибка геолокации:", err), { enableHighAccuracy: true, maximumAge: 0 });

        }, err => console.error("Ошибка геолокации:", err), { enableHighAccuracy: true });

        document.getElementById("geoButton").style.display = "none";
    });

    document.getElementById("addDpsButton").addEventListener("click", () => {
        if (!userMarker) {
            alert("Сначала разрешите геолокацию!");
            return;
        }
        
        showConfirmDpsModal();
    });

    document.getElementById("searchButton").addEventListener("click", function() {
        const searchId = document.getElementById("markerIdSearch").value;
        filterMarkersById(searchId);
    });

    document.getElementById("markerIdSearch").addEventListener("keypress", function(e) {
        if (e.key === "Enter") {
            document.getElementById("searchButton").click();
        }
    });

    map.on('click', function() {
        document.getElementById('centerNotification').classList.remove('active');
        document.getElementById('markerPopup').classList.remove('active');
        document.getElementById('dpsConfirmPopup').classList.remove('active');
    });
});