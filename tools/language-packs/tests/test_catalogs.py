"""Check the shipped data, not just temporary packs used by sync tests."""
import yaml

from packs import SURFACES, load_pack, save_pack
from sync import PACK, ROOT


def test_catalogs_round_trip(tmp_path):
    manifest = yaml.safe_load((PACK / "plugin.yaml").read_text(encoding="utf-8"))
    languages = yaml.safe_load((ROOT / "config.yaml").read_text(encoding="utf-8"))["languages"]
    assert sorted(manifest["provides_locales"]) == sorted(languages)
    for lang in languages:
        for surface in SURFACES:
            data = load_pack(PACK, lang, surface)
            assert data, (lang, surface)
            for key, value in data.items():
                assert isinstance(key, str) and key
                if surface == "web" and isinstance(value, list):
                    assert all(isinstance(item, str) for item in value)
                else:
                    assert isinstance(value, str), (lang, surface, key)
            save_pack(tmp_path, lang, surface, data)
            assert load_pack(tmp_path, lang, surface) == data
