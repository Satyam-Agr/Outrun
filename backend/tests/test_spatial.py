import time
import pytest
from app.services.spatial_engine import (
    calculate_haversine_meters,
    check_geofence,
    validate_kinetic_movement,
    calculate_weighted_centroid
)
from app.models.game import GeoPoint


def test_haversine_zero_distance():
    """Identical points must produce 0 meters."""
    dist = calculate_haversine_meters(40.7829, -73.9654, 40.7829, -73.9654)
    assert dist == 0.0


def test_haversine_accuracy():
    """Test known distance between Central Park landmarks (~750m)."""
    # Bethesda Fountain (40.7738, -73.9708) to Reservoir South (40.7850, -73.9650)
    dist = calculate_haversine_meters(40.7738, -73.9708, 40.7850, -73.9650)
    assert 1200 <= dist <= 1400


def test_geofence_boundary_check():
    """Points inside vs outside the designated radius."""
    center_lat, center_lng = 40.7829, -73.9654
    radius = 500.0

    # Exactly at center
    inside = check_geofence(center_lat, center_lng, center_lat, center_lng, radius)
    assert inside["is_inside"] is True
    assert inside["margin_meters"] == 500.0

    # Far away in Brooklyn
    outside = check_geofence(40.6782, -73.9442, center_lat, center_lng, radius)
    assert outside["is_inside"] is False
    assert outside["margin_meters"] < 0


def test_kinetic_filter_accepts_sprint():
    """Normal human sprint (~8 m/s, ~28.8 km/h) should be valid."""
    now = time.time()
    p1 = GeoPoint(lat=40.782900, lng=-73.965400, timestamp=now)
    # Move ~16 meters in 2 seconds (8 m/s)
    p2 = GeoPoint(lat=40.783044, lng=-73.965400, timestamp=now + 2.0)

    is_valid, speed = validate_kinetic_movement(p1, p2)
    assert is_valid is True
    assert speed < 13.5


def test_kinetic_filter_rejects_teleport():
    """GPS glitch jumping 500 meters in 1 second (500 m/s) must be discarded."""
    now = time.time()
    p1 = GeoPoint(lat=40.7829, lng=-73.9654, timestamp=now)
    p2 = GeoPoint(lat=40.7900, lng=-73.9654, timestamp=now + 1.0)

    is_valid, speed = validate_kinetic_movement(p1, p2)
    assert is_valid is False
    assert speed > 13.5


def test_weighted_centroid_favors_high_accuracy():
    """Samples with accuracy <= 6m should dominate inaccurate fixes."""
    samples = [
        {"lat": 40.782900, "lng": -73.965400, "accuracy": 5.0},
        {"lat": 40.783500, "lng": -73.966000, "accuracy": 22.0},
    ]
    centroid = calculate_weighted_centroid(samples)
    assert centroid is not None
    assert centroid["lat"] == 40.7829
    assert centroid["lng"] == -73.9654
