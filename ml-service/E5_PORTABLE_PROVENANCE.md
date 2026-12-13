# E5 domain package provenance and reuse

The training and development rows are derived exclusively from the retained
synthetic dataset `michaelozon/candidate-matching-synthetic`, pinned at revision
`178ab864dcad9910c5670d43e4bdbbb901a11f18`. Its dataset card declares the MIT
license and describes generated resumes, jobs and rule-derived positive lists.
The exact retained source SHA-256 is
`5f4acd57fca39f4d1951b9bffa4b918cce1abd82cd8299ac5d52d37de51e8007`.

The domain triplets and development cases are synthetic/rule-authored
engineering evidence, not human-reviewed hiring outcomes. They contain no
production CV, database export, account identifier, credential or secret.
Missing evidence remains unverified rather than a confirmed negative.

The encoder is `intfloat/multilingual-e5-small`, revision
`614241f622f53c4eeff9890bdc4f31cfecc418b3`, whose model card declares MIT.
The base model is deliberately distributed separately from this archive so its
license and hashes can be reviewed independently.

No locked evaluation rows are included. In particular, locked-v8 remains only
on the local machine and must not be uploaded to Kaggle or Colab.
