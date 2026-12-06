// Package ptytest holds helpers for tests that drive a pseudo terminal.
package ptytest

import (
	"io"
	"testing"
	"time"
)

// ReadFull reads n bytes from r. The test fails when they do not arrive
// within timeout. It does not use read deadlines, because macOS cannot set
// them on a pseudo terminal.
func ReadFull(t testing.TB, r io.Reader, n int, timeout time.Duration) []byte {
	t.Helper()
	type result struct {
		data []byte
		err  error
	}
	done := make(chan result, 1)
	go func() {
		buffer := make([]byte, n)
		_, err := io.ReadFull(r, buffer)
		done <- result{data: buffer, err: err}
	}()
	select {
	case got := <-done:
		if got.err != nil {
			t.Fatalf("read %d bytes: %v", n, got.err)
		}
		return got.data
	case <-time.After(timeout):
		t.Fatalf("read %d bytes: no data within %s", n, timeout)
		return nil
	}
}
