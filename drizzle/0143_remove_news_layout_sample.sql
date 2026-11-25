-- Owner, 27 Oct: no sample or invented content. Removes the one layout sample edition the
-- retired test script stored (source row 'test-layout-sample'). Real editions are untouched.
DELETE FROM news_articles WHERE source_row_id = 'test-layout-sample';
