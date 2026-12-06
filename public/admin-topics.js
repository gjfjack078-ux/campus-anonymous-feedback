(function () {
  'use strict';

  function closeRow(row) {
    var view = row.querySelector('.topic-admin-view');
    var edit = row.querySelector('.topic-admin-edit');
    if (!view || !edit) return;
    edit.hidden = true;
    view.hidden = false;
  }

  function openRow(row) {
    document.querySelectorAll('[data-topic-row]').forEach(function (other) {
      if (other !== row) closeRow(other);
    });
    var view = row.querySelector('.topic-admin-view');
    var edit = row.querySelector('.topic-admin-edit');
    if (!view || !edit) return;
    view.hidden = true;
    edit.hidden = false;
    var input = edit.querySelector('input[name="name"]');
    if (input) {
      input.focus();
      input.select();
    }
  }

  document.addEventListener('click', function (event) {
    var editButton = event.target.closest('[data-topic-edit]');
    if (editButton) {
      var row = editButton.closest('[data-topic-row]');
      if (row) openRow(row);
      return;
    }
    var cancelButton = event.target.closest('[data-topic-cancel]');
    if (cancelButton) {
      var cancelRow = cancelButton.closest('[data-topic-row]');
      if (cancelRow) closeRow(cancelRow);
    }
  });
}());
