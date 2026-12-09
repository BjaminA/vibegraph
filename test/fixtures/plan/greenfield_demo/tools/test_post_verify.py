from fieldmap.core.mint_ids import mint_key


def test_a_company_on_the_map_is_checked_under_its_record():
    assert len(mint_key("company post")) == 16
