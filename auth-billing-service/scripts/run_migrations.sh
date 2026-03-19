#!/bin/bash
#
# Run database migrations for auth-billing service
#
# Usage:
#   ./scripts/run_migrations.sh
#
# Environment variables:
#   DB_HOST     - PostgreSQL host (default: localhost)
#   DB_PORT     - PostgreSQL port (default: 5432)
#   DB_NAME     - Database name (default: auth_billing)
#   DB_USER     - Database user (default: postgres)
#   DB_PASSWORD - Database password (will prompt if not set)

set -e

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

echo -e "${GREEN}🗄️  Auth-Billing Service - Database Migration${NC}"
echo ""

# Get database connection info
DB_HOST="${DB_HOST:-localhost}"
DB_PORT="${DB_PORT:-5432}"
DB_NAME="${DB_NAME:-auth_billing}"
DB_USER="${DB_USER:-postgres}"

echo "📊 Connection Info:"
echo "   Host: $DB_HOST"
echo "   Port: $DB_PORT"
echo "   Database: $DB_NAME"
echo "   User: $DB_USER"
echo ""

# Check if psql is available
if ! command -v psql &> /dev/null; then
    echo -e "${RED}❌ Error: psql command not found${NC}"
    echo "   Install PostgreSQL client tools first"
    exit 1
fi

# Check if migration file exists
MIGRATION_FILE="app/db/migrations/001_entitlements.sql"
if [ ! -f "$MIGRATION_FILE" ]; then
    echo -e "${RED}❌ Error: Migration file not found: $MIGRATION_FILE${NC}"
    exit 1
fi

# Prompt for password if not set
if [ -z "$DB_PASSWORD" ]; then
    echo -n "🔑 Enter database password: "
    read -s DB_PASSWORD
    echo ""
    echo ""
fi

export PGPASSWORD="$DB_PASSWORD"

# Test connection
echo "🔌 Testing database connection..."
if ! psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d "$DB_NAME" -c "SELECT 1" > /dev/null 2>&1; then
    echo -e "${RED}❌ Error: Could not connect to database${NC}"
    echo "   Check your connection settings and credentials"
    exit 1
fi
echo -e "${GREEN}   ✅ Connected successfully${NC}"
echo ""

# Run migration
echo "🚀 Running migration: $MIGRATION_FILE"
if psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d "$DB_NAME" -f "$MIGRATION_FILE"; then
    echo ""
    echo -e "${GREEN}✅ Migration completed successfully!${NC}"
    echo ""

    # Show created tables
    echo "📋 Created tables:"
    psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d "$DB_NAME" -c "\dt public.*"
    echo ""

    # Show seeded data
    echo "🌱 Seeded apps:"
    psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d "$DB_NAME" -c "SELECT app_key, name FROM public.apps;"
    echo ""

    echo "🌱 Seeded plans:"
    psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d "$DB_NAME" -c "SELECT a.app_key, p.plan_key, p.name, p.price_cents FROM public.plans p JOIN public.apps a ON a.id = p.app_id ORDER BY a.app_key, p.plan_key;"
    echo ""

    echo -e "${GREEN}🎉 Database is ready!${NC}"
    echo ""
    echo "Next steps:"
    echo "  1. Start Redis: redis-server"
    echo "  2. Start service: uvicorn app.main:app --reload"
    echo "  3. Run tests: python tests/test_entitlements_client.py --token YOUR_TOKEN"
else
    echo ""
    echo -e "${RED}❌ Migration failed${NC}"
    exit 1
fi

unset PGPASSWORD
