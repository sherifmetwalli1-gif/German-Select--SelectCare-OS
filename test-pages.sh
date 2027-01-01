#!/bin/bash
# Frontend Page Test Suite for SelectCareOS

BASE_URL="${1:-http://localhost:3000}"
PASS=0
FAIL=0
TOTAL=0

GREEN='\033[0;32m'
RED='\033[0;31m'
NC='\033[0m'

test_page() {
    local path=$1
    local description=$2
    
    TOTAL=$((TOTAL + 1))
    
    response=$(curl -s -w "\n%{http_code}" "$BASE_URL$path")
    status_code=$(echo "$response" | tail -n1)
    body=$(echo "$response" | sed '$d')
    
    # Check for HTML and no obvious errors
    has_html=$(echo "$body" | grep -c "<!DOCTYPE html\|<html" | head -1)
    has_error=$(echo "$body" | grep -ci "error\|exception\|undefined" | head -1)
    
    if [[ "$status_code" == "200" ]] && [[ "$has_html" -gt 0 ]]; then
        echo -e "${GREEN}✓ PASS${NC} $path - $description"
        PASS=$((PASS + 1))
    else
        echo -e "${RED}✗ FAIL${NC} $path - $description (Status: $status_code)"
        FAIL=$((FAIL + 1))
    fi
}

# Example pages with invented data are closed and lead to the real page.
test_moved() {
    TOTAL=$((TOTAL + 1))
    local got
    got=$(curl -s -o /dev/null -w "%{http_code} %{redirect_url}" "$BASE_URL$1")
    got=${got/"$BASE_URL"/}
    if [[ "${got%%\?*}" == "302 $2" ]]; then echo -e "${GREEN}✓ PASS${NC} $1 - $3 (leads to $2)"; PASS=$((PASS + 1))
    else echo -e "${RED}✗ FAIL${NC} $1 - $3 (got: $got, should lead to $2)"; FAIL=$((FAIL + 1)); fi
}

echo "=============================================="
echo "SelectCareOS Frontend Page Test Suite"
echo "Base URL: $BASE_URL"
echo "=============================================="
echo ""

echo "--- Main Pages ---"
test_page "/" "Home page"
test_moved "/dashboard" "/" "Patient Dashboard"
test_moved "/premium" "/" "Premium Home"
test_page "/services" "Services page"

echo ""
echo "--- Doctor Pages ---"
test_page "/doctors" "Doctors list"
test_page "/doctor/dr-metwalli" "Doctor profile"
test_moved "/doctor-dashboard" "/ehr" "Doctor Dashboard"
test_moved "/doctor-dashboard?id=dr-metwalli&lang=de" "/ehr" "Doctor Dashboard (German)"
test_moved "/doctor-dashboard?id=dr-metwalli&tab=schedule" "/ehr" "Doctor Dashboard (Schedule)"

echo ""
echo "--- Booking & Consultation ---"
test_page "/booking" "Booking page"
test_page "/enquiry" "Enquiry page"
test_page "/impressum" "Impressum"
test_page "/video" "Video consultation"
test_page "/instant-doctor" "Instant Doctor"
test_page "/telemedicine" "Telemedicine"

echo ""
echo "--- Health Features ---"
test_page "/medisense" "MediSense"
test_moved "/daily-wellness" "/" "Daily Wellness"
test_page "/health-analytics" "Health Analytics"
test_page "/mindfulness" "Mindfulness"

echo ""
echo "--- Patient Features ---"
test_moved "/patient-dashboard" "/account" "Patient Dashboard"
test_moved "/care-team" "/account" "Care Team"
test_moved "/timeline" "/account" "Treatment Timeline"
test_moved "/family" "/account" "Family Hub"

echo ""
echo "--- Monetization ---"
test_page "/subscription" "Subscription"
test_moved "/rewards" "/" "Rewards"
test_page "/marketplace" "Marketplace"
test_page "/packages" "Care Packages"

echo ""
echo "--- Admin & Other ---"
test_moved "/admin/dashboard" "/ehr" "Admin Dashboard"
test_moved "/affiliate" "/" "Affiliate Dashboard"

echo ""
echo "=============================================="
echo -e "Results: ${GREEN}$PASS passed${NC}, ${RED}$FAIL failed${NC}, $TOTAL total"
echo "=============================================="

if [ $FAIL -gt 0 ]; then
    exit 1
fi
exit 0
