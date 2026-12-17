#!/bin/sh
# $1 is 0 for a removal. During an upgrade this script runs after the new version is installed, and must keep its command.
[ "$1" = 0 ] || exit 0
update-alternatives --remove NodeRedDesktop /opt/Node-RED-Desktop/NodeRedDesktop
