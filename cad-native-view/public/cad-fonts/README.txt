CAD text fonts
==============
Bundled font files are loaded on demand; the editor does not contact Google Fonts.
The 39 additional families come from google/fonts at the commit recorded in
 google-fonts-sources.json. That manifest records upstream files and SHA-256 hashes.
Each family's original OFL is included in licenses/. Variable fonts have been
instantiated at their default axes with weights 400/700 and normal/italic styles
as supplied upstream. No glyph design changes or character subsetting were made.
Static instances allow the browser and the PDF outline parser to use the same TTF.

The initial Liberation, Noto, DejaVu and Ubuntu families retain their bundled
license files. Arial, Times New Roman and Courier New are compatibility labels
for Liberation Sans, Serif and Mono, respectively; proprietary Microsoft font
files are not included. The 50 menu options correspond to 47 bundled families.

DWG text styles reference the TTF filename. Another CAD installation needs the
corresponding font installed to display the same typeface. PDF uses font outlines.

Script and handwriting choices appear near the start of the font menu.
Fonts without a separate bold or italic face retain their original design;
unavailable style buttons are disabled rather than changing export appearance.
