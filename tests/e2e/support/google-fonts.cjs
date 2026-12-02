// Der lokale Testbuild verwendet Systemschriften, damit Google Fonts nicht kontaktiert werden muss.
module.exports = {
  "https://fonts.googleapis.com/css2?family=Inter:wght@100..900&display=swap":
    "@font-face { font-family: 'Inter'; src: local('Arial'); font-weight: 100 900; }",
  "https://fonts.googleapis.com/css2?family=Barlow:wght@500;600;700&display=swap":
    "@font-face { font-family: 'Barlow'; src: local('Arial'); font-weight: 500 700; }",
};
