"""
Test client for the entitlements API.

This script demonstrates how to call the auth-billing service from a client app.

Prerequisites:
1. Auth-billing service running (uvicorn app.main:app --reload)
2. Valid Supabase JWT token
3. Database migrations applied
4. Redis running

Usage:
    python tests/test_entitlements_client.py --token <YOUR_JWT_TOKEN>

Or set environment variable:
    export SUPABASE_ACCESS_TOKEN=<YOUR_JWT_TOKEN>
    python tests/test_entitlements_client.py
"""

import argparse
import os
import sys
import requests
from typing import Optional


class EntitlementsClient:
    """Client for calling the entitlements API."""

    def __init__(self, base_url: str, access_token: str):
        self.base_url = base_url.rstrip('/')
        self.access_token = access_token

    def get_entitlements(self, app_key: str) -> dict:
        """
        Get entitlements for the authenticated user for a specific app.

        Args:
            app_key: The app key (e.g., 'portfolio_metrics', 'yield_curve_3d')

        Returns:
            dict: Entitlement data including features, limits, plan info
        """
        url = f"{self.base_url}/entitlements/{app_key}"
        headers = {
            "Authorization": f"Bearer {self.access_token}",
            "Content-Type": "application/json",
        }

        response = requests.get(url, headers=headers)
        response.raise_for_status()
        return response.json()


def main():
    parser = argparse.ArgumentParser(
        description="Test the entitlements API",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
Examples:
  # With token as argument
  python tests/test_entitlements_client.py --token eyJhbGc...

  # With environment variable
  export SUPABASE_ACCESS_TOKEN=eyJhbGc...
  python tests/test_entitlements_client.py

  # Custom service URL
  python tests/test_entitlements_client.py --url http://localhost:8000 --token eyJhbGc...
        """
    )
    parser.add_argument(
        "--url",
        default="http://localhost:8000",
        help="Base URL of the auth-billing service (default: http://localhost:8000)"
    )
    parser.add_argument(
        "--token",
        help="Supabase JWT access token (or set SUPABASE_ACCESS_TOKEN env var)"
    )
    parser.add_argument(
        "--app-key",
        default="portfolio_metrics",
        help="App key to test (default: portfolio_metrics)"
    )

    args = parser.parse_args()

    # Get token from args or environment
    token = args.token or os.getenv("SUPABASE_ACCESS_TOKEN")
    if not token:
        print("❌ Error: No access token provided", file=sys.stderr)
        print("   Use --token argument or set SUPABASE_ACCESS_TOKEN environment variable", file=sys.stderr)
        sys.exit(1)

    print(f"🔍 Testing entitlements API at {args.url}")
    print(f"📱 App: {args.app_key}")
    print()

    try:
        # Create client
        client = EntitlementsClient(args.url, token)

        # Test health endpoint first
        print("1️⃣ Testing health endpoint...")
        health_response = requests.get(f"{args.url}/health")
        health_response.raise_for_status()
        health_data = health_response.json()
        print(f"   ✅ Service is healthy: {health_data}")
        print()

        # Get entitlements
        print(f"2️⃣ Getting entitlements for app '{args.app_key}'...")
        entitlements = client.get_entitlements(args.app_key)

        print("   ✅ Success! Entitlements received:")
        print(f"   📦 Plan: {entitlements.get('plan_key')}")
        print(f"   🎯 Status: {entitlements.get('status')}")
        print(f"   🎨 Features: {entitlements.get('features')}")
        print(f"   📊 Limits: {entitlements.get('limits')}")
        print(f"   📅 Period end: {entitlements.get('current_period_end')}")
        print()

        # Test caching by calling again
        print("3️⃣ Testing cache by calling again...")
        entitlements_cached = client.get_entitlements(args.app_key)
        print("   ✅ Second request successful (should have been cached)")
        print()

        print("🎉 All tests passed!")
        print()
        print("💡 Tips:")
        print("   - Check Redis to see cached entries: redis-cli KEYS '*'")
        print("   - Check database to see auto-provisioned user_entitlement row")
        print("   - Try with different app keys: 'portfolio_metrics', 'yield_curve_3d'")

    except requests.exceptions.ConnectionError:
        print(f"❌ Error: Could not connect to {args.url}", file=sys.stderr)
        print("   Make sure the service is running:", file=sys.stderr)
        print("   uvicorn app.main:app --reload", file=sys.stderr)
        sys.exit(1)

    except requests.exceptions.HTTPError as e:
        print(f"❌ HTTP Error: {e}", file=sys.stderr)
        if e.response.status_code == 401:
            print("   Your token may be invalid or expired", file=sys.stderr)
            print("   Get a fresh token from your Supabase auth flow", file=sys.stderr)
        sys.exit(1)

    except Exception as e:
        print(f"❌ Error: {e}", file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
