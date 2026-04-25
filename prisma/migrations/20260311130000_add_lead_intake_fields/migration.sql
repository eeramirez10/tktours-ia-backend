-- AlterTable
ALTER TABLE "inquiries"
ADD COLUMN     "residenceCityCountry" TEXT,
ADD COLUMN     "interestType" TEXT,
ADD COLUMN     "accommodationPreference" TEXT,
ADD COLUMN     "budgetAmount" DECIMAL(12,2),
ADD COLUMN     "budgetCurrency" TEXT,
ADD COLUMN     "usPreferredCities" JSONB;
