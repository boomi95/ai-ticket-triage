"""Checks the business rules. Run: python -m unittest"""
import unittest
import triage as t

BOOKS = t.load_playbooks()
DATA_CUSTOMER = {"data_product": "Utility Data Feed"}
TARIFF_CUSTOMER = {"data_product": None}


def unsure(*possible):
    return {"disposition": (possible or ("missing_bill",))[-1], "confidence": 0.1, "possible": list(possible)}


class RoutingRules(unittest.TestCase):
    def pick(self, answer, customer=DATA_CUSTOMER):
        return t.choose(answer, BOOKS, customer)[0]

    def test_no_detail_goes_to_missing_bill(self):
        self.assertEqual(self.pick(unsure()), "missing_bill")

    def test_missing_bill_before_history_gap(self):
        self.assertEqual(self.pick(unsure("history_gap", "missing_bill")), "missing_bill")

    def test_defect_before_modification(self):
        self.assertEqual(self.pick(unsure("template_change", "template_defect")), "template_defect")

    def test_tier_1_before_tier_2(self):
        self.assertEqual(self.pick(unsure("template_defect", "credential_failure")), "credential_failure")

    def test_clear_ticket_keeps_its_own_match(self):
        clear = {"disposition": "adapter_fix", "confidence": 0.9, "possible": ["missing_bill", "adapter_fix"]}
        self.assertEqual(self.pick(clear), "adapter_fix")

    def test_tariff_only_customer_stays_with_tariff(self):
        self.assertEqual(BOOKS[self.pick(unsure(), TARIFF_CUSTOMER)]["group"], "Tariff")

    def test_unreadable_answer_goes_to_level_0(self):
        self.assertIsNone(self.pick({"disposition": None, "confidence": 0, "possible": []}))

    def test_every_disposition_is_in_the_order(self):
        self.assertEqual(sorted(t.DEFAULT_ORDER), sorted(BOOKS))


class UrgencyRules(unittest.TestCase):
    def test_uses_description_only(self):
        self.assertEqual(t.urgency({"subject": "URGENT", "description": "One bill is late."}, "")[0], "Normal")
        self.assertEqual(t.urgency({"subject": "Bill", "description": "Please treat as urgent."}, "")[0], "High")


if __name__ == "__main__":
    unittest.main()
