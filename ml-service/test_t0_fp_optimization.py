from t0_fp_optimization import candidate_score, scored


def row(**changes):
    return dict(baseline_score=.8,contradicted=0,mandatory_unmet=False,
                verified_duration_failure=False,**changes)


def test_unknown_information_does_not_cap_combined_score():
    assert candidate_score(row(),'combined')==.8


def test_confirmed_contradiction_cap_does_not_compound():
    r=row();r.update(contradicted=1,mandatory_unmet=True,verified_duration_failure=True)
    assert candidate_score(r,'combined')==.35


def test_component_ablations_do_not_apply_other_components():
    r=row();r['mandatory_unmet']=True
    assert candidate_score(r,'evidence_only')==.8
    assert candidate_score(r,'constraint_only')==.35


def test_scoring_does_not_mutate_cached_baseline():
    r=row();r['contradicted']=1
    result=scored([r],'evidence_only')
    assert 'score' not in r
    assert result[0]['score']==.35
