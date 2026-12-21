import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import send_test_alert  # noqa: E402


class BuildRequestTests(unittest.TestCase):
    def test_builds_post_to_topic_url(self):
        request = send_test_alert.build_request("abc123")
        self.assertEqual(request.get_method(), "POST")
        self.assertEqual(request.full_url, "https://ntfy.sh/abc123")

    def test_custom_server_strips_trailing_slash(self):
        request = send_test_alert.build_request("abc123", server="https://ntfy.example.org/")
        self.assertEqual(request.full_url, "https://ntfy.example.org/abc123")

    def test_sets_urgent_priority_and_title(self):
        request = send_test_alert.build_request("abc123")
        self.assertEqual(request.get_header("Priority"), "urgent")
        self.assertEqual(request.get_header("Title"), "Test: Home Alert Hub")

    def test_rejects_empty_or_unsafe_topic(self):
        for topic in ["", "a/b", "a b"]:
            with self.subTest(topic=topic):
                with self.assertRaises(ValueError):
                    send_test_alert.build_request(topic)


if __name__ == "__main__":
    unittest.main()
