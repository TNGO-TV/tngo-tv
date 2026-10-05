# Academy backend check

studio.tngo.tv returned 503. Course Studio in this repo is /course-studio and loads /api/academy-studio/session.

Real fields: accessModel free or paid, paywallEnabled, modules, lessons, lessonType video or article, previewAvailable. Quiz is not a stored lesson type yet. The template accepts quiz when Odoo supplies it.

Layout rule: current module is the milestone. At most three units on the row. Later lessons stay hidden. Free-until uses previewAvailable. No checkout in this commit. No video copied. Not deployed.
