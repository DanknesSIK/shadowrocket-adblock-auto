import unittest
from build import accepts, assemble, mitm_hosts, parse_qx, parse_shadowrocket, protected

class BuilderTests(unittest.TestCase):
    def test_domain_protection(self):
        self.assertTrue(protected("DOMAIN,login.openai.com,REJECT", ["openai.com"]))
        self.assertTrue(protected(r"^https?:\/\/pay\.alipay\.com", ["alipay.com"]))
        self.assertFalse(protected("DOMAIN,notopenai.com,REJECT", ["openai.com"]))

    def test_published_pikpak_domains_are_protected(self):
        import json
        from pathlib import Path
        root = Path(__file__).resolve().parents[1]
        cfg = json.loads((root / "sources.json").read_text(encoding="utf-8"))["settings"]
        domains = json.loads((root / "clash-meta/find-n2/sources.json").read_text(encoding="utf-8"))["consumer"]["pikpakDnsDomains"]
        for domain in domains:
            with self.subTest(domain=domain):
                self.assertIn(domain, cfg["protected_domain_suffixes"])
                self.assertFalse(accepts("Rule", "DOMAIN-SUFFIX," + domain + ",REJECT", cfg))
                self.assertFalse(accepts("URL Rewrite", "https://api." + domain + "/login - reject", cfg))

    def test_rules_are_reject_only(self):
        cfg = {"protected_domain_suffixes": ["qq.com"]}
        self.assertTrue(accepts("Rule", "DOMAIN,ads.test.com,REJECT", cfg))
        self.assertFalse(accepts("Rule", "DOMAIN,ads.test.com,DIRECT", cfg))
        self.assertFalse(accepts("Rule", "DOMAIN,wx.qq.com,REJECT", cfg))
        self.assertTrue(accepts("URL Rewrite", r"^https:\/\/ads\.test\.com\/ad - reject", cfg))
        self.assertFalse(accepts("URL Rewrite", r"^https:\/\/ads\.test\.com\/ad - rewrite https://evil.test", cfg))

    def test_qx_subset(self):
        data = r"hostname = api.zhihu.com" + "\n" + r"^https?:\/\/api\.zhihu\.com\/splash url reject" + "\n"
        parsed, unused = parse_qx(data)
        self.assertEqual(unused, 0)
        self.assertEqual(len(parsed["URL Rewrite"]), 1)
        self.assertEqual(len(parsed["MITM"]), 1)

    def test_pikpak_region_check_is_not_treated_as_an_advertisement(self):
        cfg = {"protected_domain_suffixes": []}
        for line in (
                "https://access.mypikpak.com/access_controller/v1/area_accessible - reject",
                r"^https:\/\/access\.mypikpak\.com\/access_controller\/v1\/area_accessible - reject"):
            self.assertFalse(accepts("URL Rewrite", line, cfg))
        self.assertTrue(accepts("URL Rewrite", "https://access.mypikpak.com/advertisement - reject", cfg))
        self.assertTrue(accepts("URL Rewrite", "https://example.com/access_controller/v1/area_accessible - reject", cfg))

    def test_aggregate(self):
        cfg = {"settings": {
            "name":"Test","description":"Test","include_rules":True,
            "include_url_rewrite":True,"include_body_rewrite":True,
            "include_remote_scripts":False,"include_header_rewrite":False,"include_map_local":False,
            "mitm_selected_suffixes":["zhihu.com"],
            "protected_domain_suffixes":["openai.com","qq.com"],
            "max_output_bytes":200000,"min_output_rules":2},
            "sources":[{"id":"test","enabled":True,"format":"shadowrocket","url":"https://example.com"}]}
        content = """[Rule]
DOMAIN,ads.zhihu.com,REJECT
DOMAIN,ads.zhihu.com,REJECT
DOMAIN,openai.com,REJECT
[URL Rewrite]
^https://api.zhihu.com/ad - reject
[Script]
xyz = type=http-response, script-path=https://evil.com/script.js
[MITM]
hostname = %APPEND% api.zhihu.com,qq.com,*.openai.com
"""
        module, report = assemble(cfg, {"test":(content,"abc")})
        self.assertEqual(module.count("DOMAIN,ads.zhihu.com,REJECT"), 1)
        self.assertNotIn("DOMAIN,openai.com", module)
        self.assertNotIn("script-path=", module)
        self.assertIn("api.zhihu.com", module)
        self.assertNotIn("qq.com", module)
        self.assertEqual(report["total_rules"], 2)


    def test_explicit_third_party_script_whitelist(self):
        cfg = {
            "include_remote_scripts": True,
            "trusted_script_source_ids": ["letswish-curated"],
            "approved_script_files": {"zhihu.js": ["zhihu.com"]},
            "protected_domain_suffixes": ["openai.com", "alipay.com", "qq.com"],
        }
        good = (r"zhihu_feed = type=http-response,pattern=^https?:\\/\\/api\\.zhihu\\.com\\/topstory\\/recommend,"
                "requires-body=1,script-path=https://raw.githubusercontent.com/zirawell/R-Store/main/Res/Scripts/AntiAd/zhihu.js")
        self.assertTrue(accepts("Script", good, cfg, "letswish-curated"))
        self.assertFalse(accepts("Script", good, cfg, "fmz200-allapps"))
        self.assertFalse(accepts("Script", good.replace("zhihu.js", "unknown.js"), cfg, "letswish-curated"))
        self.assertFalse(accepts("Script", good.replace(r"api\\.zhihu\\.com", r"pay\\.alipay\\.com"),
                                 cfg, "letswish-curated"))
        self.assertFalse(accepts("Script", good.replace("http-response", "http-request"),
                                 cfg, "letswish-curated"))
        cfg["include_remote_scripts"] = False
        self.assertFalse(accepts("Script", good, cfg, "letswish-curated"))

if __name__ == "__main__":
    unittest.main()
