import math
from typing import List, Dict, Any, Optional, Tuple
from app.core.config import settings
from app.models.game import GeoPoint


def calculate_haversine_meters(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """
    Calculate the great-circle distance between two GPS coordinates in meters
    using the Haversine formula.
    """
    if lat1 == lat2 and lon1 == lon2:
        return 0.0

    r = 6371000.0  # Earth's mean radius in meters
    d_lat = math.radians(lat2 - lat1)
    d_lon = math.radians(lon2 - lon1)
    
    a = (
        math.sin(d_lat / 2.0) ** 2
        + math.cos(math.radians(lat1))
        * math.cos(math.radians(lat2))
        * math.sin(d_lon / 2.0) ** 2
    )
    c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))
    return r * c


def check_geofence(
    player_lat: float,
    player_lng: float,
    center_lat: float,
    center_lng: float,
    radius_meters: float
) -> Dict[str, Any]:
    """
    Check if a player coordinate is inside the circular match geofence.
    """
    distance = calculate_haversine_meters(player_lat, player_lng, center_lat, center_lng)
    return {
        "is_inside": distance <= radius_meters,
        "distance_from_center": round(distance, 1),
        "margin_meters": round(radius_meters - distance, 1)
    }


def validate_kinetic_movement(
    prev_point: Optional[GeoPoint],
    new_point: GeoPoint,
    max_speed_ms: float = settings.MAX_SPRINT_SPEED_MS
) -> Tuple[bool, float]:
    """
    Validate that physical displacement between two GPS fixes is physically possible.
    Rejects GPS multipath teleports or spoofing (speed > 13.5 m/s, ~48.6 km/h).
    Returns (is_valid, calculated_speed_ms).
    """
    if not prev_point:
        return True, 0.0

    dt = new_point.timestamp - prev_point.timestamp
    # If points arrived almost simultaneously (< 0.2s), check pure distance
    if dt <= 0.2:
        dist = calculate_haversine_meters(prev_point.lat, prev_point.lng, new_point.lat, new_point.lng)
        return dist <= 3.0, 0.0

    dist = calculate_haversine_meters(prev_point.lat, prev_point.lng, new_point.lat, new_point.lng)
    speed = dist / dt
    
    is_valid = speed <= max_speed_ms
    return is_valid, speed


def calculate_weighted_centroid(samples: List[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    """
    Calculate an inverse-variance weighted centroid from a burst of GPS fixes.
    Filters out samples with accuracy > ACCURACY_CEILING_MAX.
    Weights each point by 1 / (accuracy^2).
    """
    if not samples:
        return None

    # Filter out inaccurate samples
    valid_samples = [s for s in samples if s.get("accuracy", 999.0) <= settings.ACCURACY_CEILING_MAX]
    if not valid_samples:
        valid_samples = samples[:1]  # fallback if all were discarded

    if len(valid_samples) == 1:
        s = valid_samples[0]
        return {
            "lat": round(s["lat"], 6),
            "lng": round(s["lng"], 6),
            "accuracy": round(s["accuracy"], 1),
            "heading": s.get("heading", 0.0),
            "speed": s.get("speed", 0.0)
        }

    sum_weights = 0.0
    weighted_lat = 0.0
    weighted_lng = 0.0
    min_accuracy = float("inf")
    best_sample = valid_samples[0]

    for sample in valid_samples:
        acc = sample.get("accuracy", 10.0)
        if acc < min_accuracy:
            min_accuracy = acc
            best_sample = sample
        
        weight = 1.0 / max(1.0, acc * acc)
        sum_weights += weight
        weighted_lat += sample["lat"] * weight
        weighted_lng += sample["lng"] * weight

    # If the user got an exceptional fix (accuracy <= 6m), prefer that directly
    if best_sample.get("accuracy", 10.0) <= 6.0:
        return {
            "lat": round(best_sample["lat"], 6),
            "lng": round(best_sample["lng"], 6),
            "accuracy": round(best_sample["accuracy"], 1),
            "heading": best_sample.get("heading", 0.0),
            "speed": best_sample.get("speed", 0.0)
        }

    return {
        "lat": round(weighted_lat / sum_weights, 6),
        "lng": round(weighted_lng / sum_weights, 6),
        "accuracy": round(min_accuracy, 1),
        "heading": best_sample.get("heading", 0.0),
        "speed": best_sample.get("speed", 0.0)
    }
