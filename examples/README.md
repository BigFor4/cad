# Synthetic contract examples

`model.synthetic.json` is a hand-authored design example: a 3000 × 4000 mm LINE has length 5000 mm; there is also an empty layer and a native GROUP membership. No actual DWG has been parsed to create this example.

The `support` fields illustrate intended feature metadata for a future decoder, not capabilities of this repository. `preservationVerified=false` is deliberate. Completeness counts the six modeled native objects (two layers, one GROUP, one block record, one layout, one LINE); a real drawing has additional objects that a real inventory must include.

`fidelity.synthetic.json` explicitly blocks export because no converter implementation exists. It demonstrates the difference between read/represented/edited/preserved and native interoperability evidence.

These examples only exercise the draft JSON contract. They are not CAD fixtures, oracle outputs, performance measurements or proof of conversion fidelity.
